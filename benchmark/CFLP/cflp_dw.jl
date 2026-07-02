# cflp_dw.jl
#
# Dantzig-Wolfe (Branch-Cut-and-Price) decomposition for CFLP via Coluna.jl
#
# Two decomposition modes selected at runtime:
#
#   :facility  (default / standard)
#     @axis     = I (facilities)
#     x[I, J], y[I]  — first dim I → assigned to subproblem i
#     Subproblem i : capacity constraint  Σ_j d[i,j]*x[i,j] <= V*y[i]   (knapsack MILP)
#     Master       : assignment constraints  Σ_i x[i,j] = 1             (linking)
#
#   :client
#     @axis     = J (clients)
#     x[J, I]  — first dim J → assigned to subproblem j
#     y[I]     — no axis → master variable
#     Subproblem j : assignment constraint  Σ_i x[j,i] = 1              (trivial LP)
#     Master       : capacity constraints   Σ_j d[i,j]*x[j,i] <= V*y[i] (linking)
#
# NOTE: BlockDecomposition assigns variables to subproblems based on the FIRST
#       dimension being an @axis. Hence x must have the axis as dimension 1.
#
# Usage:
#   julia cflp_dw.jl <data.txt> [facility|client] [maxnodes] [heur_tlimit]

using JuMP, BlockDecomposition, Coluna
import MathOptInterface as MOI
import GLPK

include("data_utils.jl")

# ── Model builders ─────────────────────────────────────────────────────────────

function build_facility_decomp(d::CFLPData, coluna)
    cost_of     = Dict((i,j) => c   for (i,j,c,dem) in d.pairs)
    demand_of   = Dict((i,j) => dem for (i,j,c,dem) in d.pairs)
    valid       = Set((i,j) for (i,j,_,_) in d.pairs)
    fac_clients, cli_facs = adjacency(d)

    m = BlockModel(coluna, direct_model = true)
    @axis(I, d.facilities)
    @variable(m, y[I], Bin)
    @variable(m, x[I, d.clients], Bin)   # I (axis) is dim-1 → subproblem i
    for i in I, j in d.clients
        (i, j) ∉ valid && fix(x[i, j], 0; force = true)
    end
    @objective(m, Min,
        sum(d.fixed_cost * y[i] for i in I) +
        sum(cost_of[(i,j)] * x[i,j] for (i,j) in valid))
    @constraint(m, cap[i in I],
        sum(demand_of[(i,j)] * x[i,j] for j in fac_clients[i]) <= d.capacity * y[i])
    @constraint(m, assign[j in d.clients],
        sum(x[i,j] for i in cli_facs[j]) == 1)
    @dantzig_wolfe_decomposition(m, dec, I)
    specify!.(BlockDecomposition.getsubproblems(dec), lower_multiplicity=1, upper_multiplicity=1)
    return m
end

function build_client_decomp(d::CFLPData, coluna)
    cost_of     = Dict((i,j) => c   for (i,j,c,dem) in d.pairs)
    demand_of   = Dict((i,j) => dem for (i,j,c,dem) in d.pairs)
    valid       = Set((i,j) for (i,j,_,_) in d.pairs)
    fac_clients, cli_facs = adjacency(d)

    m = BlockModel(coluna, direct_model = true)
    @axis(J, d.clients)
    @variable(m, y[d.facilities], Bin)      # no axis → master
    @variable(m, x[J, d.facilities], Bin)   # J (axis) is dim-1 → subproblem j
    for j in J, i in d.facilities
        (i, j) ∉ valid && fix(x[j, i], 0; force = true)
    end
    @objective(m, Min,
        sum(d.fixed_cost * y[i] for i in d.facilities) +
        sum(cost_of[(i,j)] * x[j, i] for (i,j) in valid))
    @constraint(m, assign[j in J],
        sum(x[j, i] for i in cli_facs[j]) == 1)
    @constraint(m, cap[i in d.facilities],
        sum(demand_of[(i,j)] * x[j, i] for j in fac_clients[i]) <= d.capacity * y[i])
    @dantzig_wolfe_decomposition(m, dec, J)
    specify!.(BlockDecomposition.getsubproblems(dec), lower_multiplicity=1, upper_multiplicity=1)
    return m
end

# ── JSON helpers ───────────────────────────────────────────────────────────────

_jv(x::Nothing) = "null"
_jv(x::Float64) = isfinite(x) ? string(x) : "null"
_jv(x::Number)  = string(x)
_jv(x::String)  = "\"$x\""

# ── Main ─────────────────────────────────────────────────────────────────────

function solve_cflp_dw(data_file::String, decomp::Symbol;
                        maxnumnodes::Int = 100,
                        restmastipheur_timelimit::Int = 30)
    println("loading data: ", data_file)
    d = parse_cflp_txt(data_file)
    println("facilities=$(length(d.facilities))  clients=$(length(d.clients))  pairs=$(length(d.pairs))")
    println("decomposition: ", decomp)

    coluna = JuMP.optimizer_with_attributes(
        Coluna.Optimizer,
        "params" => Coluna.Params(
            solver = Coluna.Algorithm.BranchCutAndPriceAlgorithm(
                maxnumnodes              = maxnumnodes,
                restmastipheur_timelimit = restmastipheur_timelimit,
                stdout_json              = true,
            )
        ),
        "default_optimizer" => GLPK.Optimizer
    )

    m = decomp == :facility ? build_facility_decomp(d, coluna) :
                              build_client_decomp(d, coluna)

    println("optimizing")
    t0 = time()
    JuMP.optimize!(m)
    runtime = round(time() - t0; digits = 3)

    status = JuMP.termination_status(m)
    ps     = JuMP.primal_status(m)
    println("termination status = ", status)
    println("primal status      = ", ps)

    obj = ps in (MOI.FEASIBLE_POINT, MOI.NEARLY_FEASIBLE_POINT) ?
          JuMP.objective_value(m) : nothing
    obj !== nothing ? println("objective value    = ", obj) :
                      println("No feasible solution found.")

    db  = try JuMP.dual_objective_value(m) catch; nothing end
    pb  = obj
    gap = (db !== nothing && pb !== nothing && pb != 0.0) ?
          abs(pb - db) / abs(pb) : nothing

    # Emit structured JSON for the backend log parser
    println("RESULT_JSON:{\"status\":$(_jv(string(status))),\"objective\":$(_jv(obj)),\"db\":$(_jv(db)),\"pb\":$(_jv(pb)),\"gap\":$(_jv(gap)),\"runtime\":$(_jv(runtime)),\"nodes\":-1}")
end

if abspath(PROGRAM_FILE) == @__FILE__
    length(ARGS) < 1 && error("Usage: julia cflp_dw.jl <data.txt> [facility|client] [maxnodes] [heur_tlimit]")
    data_file = isabspath(ARGS[1]) ? ARGS[1] : joinpath(@__DIR__, ARGS[1])
    decomp    = length(ARGS) >= 2 ? Symbol(ARGS[2]) : :facility
    maxnodes  = length(ARGS) >= 3 ? parse(Int, ARGS[3]) : 100
    heur_tl   = length(ARGS) >= 4 ? parse(Int, ARGS[4]) : 30
    decomp in (:facility, :client) || error("decomp must be 'facility' or 'client'")
    solve_cflp_dw(data_file, decomp; maxnumnodes=maxnodes, restmastipheur_timelimit=heur_tl)
end

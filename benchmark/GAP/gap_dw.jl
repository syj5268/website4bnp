# gap_dw.jl
#
# Dantzig-Wolfe (Branch-Cut-and-Price) decomposition for GAP via Coluna.jl
#
# Two decomposition modes selected at runtime:
#
#   :machine  (default / standard)
#     @axis     = I (machines)
#     x[I, J]  — first dim I → assigned to subproblem i
#     Subproblem i : capacity constraint  Σ_j a[i,j]*x[i,j] <= b[i]  (knapsack MILP)
#     Master       : assignment constraints  Σ_i x[i,j] = 1          (linking)
#
#   :job
#     @axis     = J (jobs)
#     x[J, I]  — first dim J → assigned to subproblem j
#     Subproblem j : assignment constraint  Σ_i x[j,i] = 1           (trivial LP)
#     Master       : capacity constraints   Σ_j a[i,j]*x[j,i] <= b[i] (linking)
#
# Usage:
#   julia --project=. benchmark/GAP/gap_dw.jl toy-example/toy_3m_8j_s42.json [machine|job] [maxnodes] [heur_tlimit]

using JuMP, BlockDecomposition, Coluna
import MathOptInterface as MOI
import GLPK

include("data_utils.jl")

# ── Model builders ─────────────────────────────────────────────────────────────

function build_machine_decomp(d::GAPData, coluna)
    m = BlockModel(coluna, direct_model = true)
    @axis(I, d.machines)

    @variable(m, x[I, d.jobs], Bin)   # I (axis) is dim-1 → subproblem i

    @objective(m, Min,
        sum(d.cost[i, j] * x[i, j] for i in I, j in d.jobs))

    # local to subproblem i → knapsack capacity
    @constraint(m, cap[i in I],
        sum(d.resource[i, j] * x[i, j] for j in d.jobs) <= d.capacity[i])

    # cross-machine → master linking
    @constraint(m, assign[j in d.jobs],
        sum(x[i, j] for i in I) == 1)

    @dantzig_wolfe_decomposition(m, dec, I)
    specify!.(BlockDecomposition.getsubproblems(dec), lower_multiplicity=1, upper_multiplicity=1)
    return m
end

function build_job_decomp(d::GAPData, coluna)
    m = BlockModel(coluna, direct_model = true)
    @axis(J, d.jobs)

    @variable(m, x[J, d.machines], Bin)  # J (axis) is dim-1 → subproblem j

    @objective(m, Min,
        sum(d.cost[i, j] * x[j, i] for i in d.machines, j in J))

    # local to subproblem j → trivial assignment
    @constraint(m, assign[j in J],
        sum(x[j, i] for i in d.machines) == 1)

    # cross-job → master linking
    @constraint(m, cap[i in d.machines],
        sum(d.resource[i, j] * x[j, i] for j in J) <= d.capacity[i])

    @dantzig_wolfe_decomposition(m, dec, J)
    specify!.(BlockDecomposition.getsubproblems(dec), lower_multiplicity=1, upper_multiplicity=1)
    return m
end

# ── JSON helpers ───────────────────────────────────────────────────────────────

_jv(::Nothing)  = "null"
_jv(x::Float64) = isfinite(x) ? string(x) : "null"
_jv(x::Number)  = string(x)
_jv(x::String)  = "\"$x\""

# ── Main ─────────────────────────────────────────────────────────────────────

function solve_gap_dw(data_file::String, decomp::Symbol;
                      maxnumnodes::Int = 100,
                      restmastipheur_timelimit::Int = 30)
    println("loading data: ", data_file)
    d = parse_gap_json(data_file)
    println("machines=$(d.num_machines)  jobs=$(d.num_jobs)")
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

    m = decomp == :machine ? build_machine_decomp(d, coluna) :
                             build_job_decomp(d, coluna)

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

    println("RESULT_JSON:{\"status\":$(_jv(string(status))),\"objective\":$(_jv(obj)),\"db\":$(_jv(db)),\"pb\":$(_jv(pb)),\"gap\":$(_jv(gap)),\"runtime\":$(_jv(runtime)),\"nodes\":-1}")
end

if abspath(PROGRAM_FILE) == @__FILE__
    length(ARGS) < 1 && error("Usage: julia gap_dw.jl <data.json> [machine|job] [maxnodes] [heur_tlimit]")
    data_file = isabspath(ARGS[1]) ? ARGS[1] : joinpath(@__DIR__, ARGS[1])
    decomp    = length(ARGS) >= 2 ? Symbol(ARGS[2]) : :machine
    maxnodes  = length(ARGS) >= 3 ? parse(Int, ARGS[3]) : 100
    heur_tl   = length(ARGS) >= 4 ? parse(Int, ARGS[4]) : 30
    decomp in (:machine, :job) || error("decomp must be 'machine' or 'job'")
    solve_gap_dw(data_file, decomp; maxnumnodes=maxnodes, restmastipheur_timelimit=heur_tl)
end

# cflp_model.jl
#
# Capacitated Facility Location Problem
#
# Variables:
#   y[i]      = 1 if facility i is opened
#   x[(i,j)]  = 1 if client j is served by facility i (only valid pairs)
#
# Formulation:
#   min  sum_i fixed_cost * y[i]  +  sum_{(i,j)} transport_cost[i,j] * x[(i,j)]
#   s.t.
#     sum_j demand[i,j] * x[(i,j)] <= capacity * y[i]   for all i
#     sum_i x[(i,j)] == 1                               for all j
#     x[(i,j)], y[i] binary
#
# Data format (cap-10 .txt):
#   Line 1  : (blank / CR)
#   Line 2  : "Code  N"
#   Line 3  : "Dimension   Fixed Cost    Capacity"
#   Line 4  : "<dim>   <fixed_cost>   <capacity>"
#   Line 5  : "Facility  Client  Transportation Cost   Demand"
#   Lines 6+: "<i>  <j>  <cost>  <demand>"
#
# Usage:
#   julia --project=. benchmark/CFLP/cflp_model.jl toy-example/toy_4f_10c_s42.txt

using JuMP
import MathOptInterface as MOI

import Gurobi
const OPTIMIZER = Gurobi.Optimizer

include("data_utils.jl")

# ── Model ────────────────────────────────────────────────────────────────────

function build_cflp_model(d::CFLPData)
    cost_of   = Dict((i,j) => c   for (i,j,c,dem) in d.pairs)
    demand_of = Dict((i,j) => dem for (i,j,c,dem) in d.pairs)
    fac_clients, cli_facs = adjacency(d)

    valid_pairs = [(i, j) for (i,j,_,_) in d.pairs]

    model = Model(OPTIMIZER)

    @variable(model, y[d.facilities], Bin)
    @variable(model, x[valid_pairs],  Bin)

    @objective(model, Min,
        sum(d.fixed_cost * y[i] for i in d.facilities)
        + sum(cost_of[p] * x[p] for p in valid_pairs)
    )

    # Capacity constraints
    @constraint(model, cap[i in d.facilities],
        sum(demand_of[(i,j)] * x[(i,j)] for j in fac_clients[i])
        <= d.capacity * y[i]
    )

    # Assignment constraints
    @constraint(model, assign[j in d.clients],
        sum(x[(i,j)] for i in cli_facs[j]) == 1
    )

    return model, x, y
end

# ── Main ─────────────────────────────────────────────────────────────────────

_jv(::Nothing)  = "null"
_jv(x::Float64) = isfinite(x) ? string(x) : "null"
_jv(x::Number)  = string(x)
_jv(x::String)  = "\"$x\""

function solve_cflp(data_file::String)
    println("loading data: ", data_file)
    d = parse_cflp_txt(data_file)

    println("facilities : ", length(d.facilities),
            "  clients : ", length(d.clients),
            "  valid pairs : ", length(d.pairs))

    println("building model")
    model, x, y = build_cflp_model(d)

    println("optimizing")
    t0 = time()
    optimize!(model)
    runtime = round(time() - t0; digits = 3)

    status = termination_status(model)
    ps     = primal_status(model)
    println("termination status = ", status)
    println("primal status      = ", ps)

    obj = nothing
    if ps in (MOI.FEASIBLE_POINT, MOI.NEARLY_FEASIBLE_POINT)
        obj = objective_value(model)
        println("objective value    = ", obj)
        open_facs = [i for i in d.facilities if value(y[i]) > 0.5]
        println("\nOpened facilities (", length(open_facs), "): ", open_facs)
    else
        println("No feasible solution found.")
    end

    db  = try dual_objective_value(model) catch; nothing end
    pb  = obj
    gap = (db !== nothing && pb !== nothing && pb != 0.0) ?
          abs(pb - db) / abs(pb) : nothing
    println("RESULT_JSON:{\"status\":$(_jv(string(status))),\"objective\":$(_jv(obj)),\"db\":$(_jv(db)),\"pb\":$(_jv(pb)),\"gap\":$(_jv(gap)),\"runtime\":$(_jv(runtime)),\"nodes\":-1}")
end

if abspath(PROGRAM_FILE) == @__FILE__
    length(ARGS) < 1 && error("Usage: julia cflp_model.jl <path/to/NCapM.txt>")
    data_file = isabspath(ARGS[1]) ? ARGS[1] : joinpath(@__DIR__, ARGS[1])
    solve_cflp(data_file)
end

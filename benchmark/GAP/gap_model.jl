# gap_model.jl
#
# Generalized Assignment Problem (GAP)
#
# Variables:
#   x[i,j] = 1 if job j is assigned to machine i
#
# Formulation:
#   min sum_i sum_j c[i,j] x[i,j]
#
#   sum_i x[i,j] = 1                 for each job j
#   sum_j a[i,j] x[i,j] <= b[i]      for each machine i
#   x[i,j] binary
#
# Usage:
#   julia --project=. benchmark/GAP/gap_model.jl benchmark/GAP/toy-example/toy_3m_8j_s42.json

using JSON
using JuMP
import MathOptInterface as MOI

# Solver
# import HiGHS
# const OPTIMIZER = HiGHS.Optimizer

import Gurobi
const OPTIMIZER = Gurobi.Optimizer

function build_gap_model(data)
    m = data["num_machines"]
    n = data["num_jobs"]

    I = 1:m
    J = 1:n

    b = data["capacity"]   # b[i]
    a = data["resource"]   # a[i][j]
    c = data["cost"]       # c[i][j]

    model = Model(OPTIMIZER)

    @variable(model, x[i in I, j in J], Bin)

    @objective(
        model,
        Min,
        sum(c[i][j] * x[i, j] for i in I, j in J)
    )

    @constraint(
        model,
        assignment[j in J],
        sum(x[i, j] for i in I) == 1
    )

    @constraint(
        model,
        capacity[i in I],
        sum(a[i][j] * x[i, j] for j in J) <= b[i]
    )

    return model, x
end

_jv(::Nothing)  = "null"
_jv(x::Float64) = isfinite(x) ? string(x) : "null"
_jv(x::Number)  = string(x)
_jv(x::String)  = "\"$x\""

function solve_gap(data_file::String)
    println("Loading GAP data: ", data_file)
    data = JSON.parsefile(data_file)

    model, x = build_gap_model(data)

    println("Optimizing original GAP formulation...")
    t0 = time()
    optimize!(model)
    runtime = round(time() - t0; digits = 3)

    println()
    status = termination_status(model)
    ps     = primal_status(model)
    println("Termination status = ", status)
    println("Primal status      = ", ps)

    obj = nothing
    if ps in (MOI.FEASIBLE_POINT, MOI.NEARLY_FEASIBLE_POINT)
        obj = objective_value(model)
        println("Objective value    = ", obj)

        I = 1:data["num_machines"]
        J = 1:data["num_jobs"]

        println()
        println("Assignments:")
        for j in J
            for i in I
                if value(x[i, j]) > 0.5
                    println("job ", j, " -> machine ", i)
                end
            end
        end
    else
        println("No feasible solution found.")
    end

    db  = try dual_objective_value(model) catch; nothing end
    pb  = obj
    gap = (db !== nothing && pb !== nothing && pb != 0.0) ?
          abs(pb - db) / abs(pb) : nothing
    println("RESULT_JSON:{\"status\":$(_jv(string(status))),\"objective\":$(_jv(obj)),\"db\":$(_jv(db)),\"pb\":$(_jv(pb)),\"gap\":$(_jv(gap)),\"runtime\":$(_jv(runtime)),\"nodes\":-1}")

    return model, x
end

if abspath(PROGRAM_FILE) == @__FILE__
    length(ARGS) < 1 && error("Usage: julia --project=. gap_model.jl data.json")
    data_file = isabspath(ARGS[1]) ? ARGS[1] : joinpath(@__DIR__, ARGS[1])
    solve_gap(data_file)
end
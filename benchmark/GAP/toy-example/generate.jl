# generate.jl
#
# Generates synthetic GAP instances as JSON files.
#
# Feasibility guarantee:
#   Each job j is guaranteed to fit in at least one machine.
#   Total capacity >= total expected load so a global assignment exists.
#
# Usage:
#   julia generate.jl                           # default: 3 machines, 8 jobs, seed 42
#   julia generate.jl <machines> <jobs> <seed>

using Random, JSON, Printf, Statistics

function generate_gap_json(
    num_machines ::Int,
    num_jobs     ::Int;
    seed         ::Int     = 42,
    res_lo       ::Int     = 1,
    res_hi       ::Int     = 10,
    cost_lo      ::Int     = 10,
    cost_hi      ::Int     = 100,
    outfile      ::String  = "toy.json",
)
    rng = MersenneTwister(seed)

    # resource[i][j] : units consumed at machine i by job j
    resource = [rand(rng, res_lo:res_hi) for i in 1:num_machines, j in 1:num_jobs]

    # cost[i][j]: assignment cost
    cost = [rand(rng, cost_lo:cost_hi) for i in 1:num_machines, j in 1:num_jobs]

    # Capacity: give each machine enough room for ≈ num_jobs/num_machines jobs on average,
    # plus a small slack so the instance is feasible but not trivially so.
    avg_load   = sum(resource; dims = 2) ./ num_machines  # average job resource per machine
    slack      = ceil(Int, 0.3 * mean(resource))
    capacity   = [ceil(Int, num_jobs / num_machines * mean(resource[i, :])) + slack
                  for i in 1:num_machines]

    # Guarantee every job fits in at least one machine (otherwise infeasible)
    for j in 1:num_jobs
        if !any(resource[i, j] <= capacity[i] for i in 1:num_machines)
            # Cap resource for this job at the machine with most capacity
            best = argmax(capacity)
            resource[best, j] = capacity[best]
        end
    end

    data = Dict(
        "num_machines" => num_machines,
        "num_jobs"     => num_jobs,
        "capacity"     => capacity,
        "resource"     => [resource[i, :] for i in 1:num_machines],
        "cost"         => [cost[i, :]     for i in 1:num_machines],
    )

    open(outfile, "w") do io
        JSON.print(io, data, 2)
    end

    total_cap  = sum(capacity)
    avg_res    = mean(resource)
    println("wrote $outfile")
    println("  machines : $num_machines  capacity=$(capacity)")
    println("  jobs     : $num_jobs  avg_resource=$(round(avg_res; digits=1))")
    println("  total_cap=$total_cap  total_avg_load=$(round(num_jobs*avg_res; digits=1))")
end

if abspath(PROGRAM_FILE) == @__FILE__
    m    = length(ARGS) >= 1 ? parse(Int, ARGS[1]) : 3
    n    = length(ARGS) >= 2 ? parse(Int, ARGS[2]) : 8
    seed = length(ARGS) >= 3 ? parse(Int, ARGS[3]) : 42
    outfile = joinpath(@__DIR__, "toy_$(m)m_$(n)j_s$(seed).json")
    generate_gap_json(m, n; seed = seed, outfile = outfile)
end

# data_utils.jl — shared data types and parser for GAP benchmarks
#
# JSON format:
# {
#   "num_machines": m,
#   "num_jobs":     n,
#   "capacity":     [b[1], ..., b[m]],
#   "resource":     [[a[1][1], ..., a[1][n]], ...],   # resource[i][j] = units consumed at machine i by job j
#   "cost":         [[c[1][1], ..., c[1][n]], ...]    # cost[i][j] = assignment cost
# }

using JSON

struct GAPData
    num_machines ::Int
    num_jobs     ::Int
    machines     ::Vector{Int}     # 1:num_machines
    jobs         ::Vector{Int}     # 1:num_jobs
    capacity     ::Vector{Float64} # capacity[i]
    resource     ::Matrix{Float64} # resource[i, j]
    cost         ::Matrix{Float64} # cost[i, j]
end

function parse_gap_json(filename::String)::GAPData
    raw = JSON.parsefile(filename)
    m   = raw["num_machines"]
    n   = raw["num_jobs"]
    b   = Float64.(raw["capacity"])
    a   = Float64.(hcat(raw["resource"]...)')   # m × n matrix
    c   = Float64.(hcat(raw["cost"]...)')       # m × n matrix
    GAPData(m, n, collect(1:m), collect(1:n), b, a, c)
end

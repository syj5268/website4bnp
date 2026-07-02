# data_utils.jl — shared data types and parser for CFLP benchmarks
#
# Data format (cap-10 .txt):
#   Line 1  : (blank / CR)
#   Line 2  : "Code  N"
#   Line 3  : "Dimension   Fixed Cost    Capacity"
#   Line 4  : "<dim>   <fixed_cost>   <capacity>"
#   Line 5  : "Facility  Client  Transportation Cost   Demand"
#   Lines 6+: "<i>  <j>  <cost>  <demand>"

struct CFLPData
    facilities  ::Vector{Int}
    clients     ::Vector{Int}
    fixed_cost  ::Float64
    capacity    ::Float64
    pairs       ::Vector{Tuple{Int,Int,Float64,Float64}}  # (i, j, cost, demand)
end

function parse_cflp_txt(filename::String)::CFLPData
    raw   = readlines(filename)
    lines = [replace(l, "\r" => "") for l in raw]
    dim_values_line = data_start = 0
    for (k, l) in enumerate(lines)
        s = strip(l)
        if occursin("Dimension", s);    dim_values_line = k + 1
        elseif occursin("Facility", s); data_start = k + 1; break
        end
    end
    @assert dim_values_line > 0 && data_start > 0 "Cannot locate header in $filename"
    parts      = split(strip(lines[dim_values_line]))
    fixed_cost = parse(Float64, parts[2])
    capacity   = parse(Float64, parts[3])
    pairs      = Tuple{Int,Int,Float64,Float64}[]
    facilities = Set{Int}(); clients = Set{Int}()
    for k in data_start:length(lines)
        s = strip(lines[k]); isempty(s) && continue
        p = split(s); length(p) < 4 && continue
        i = parse(Int, p[1]); j = parse(Int, p[2])
        c = parse(Float64, p[3]); dem = parse(Float64, p[4])
        push!(pairs, (i, j, c, dem)); push!(facilities, i); push!(clients, j)
    end
    CFLPData(sort(collect(facilities)), sort(collect(clients)), fixed_cost, capacity, pairs)
end

function adjacency(d::CFLPData)
    fac_clients = Dict(i => Int[] for i in d.facilities)
    cli_facs    = Dict(j => Int[] for j in d.clients)
    for (i, j, _, _) in d.pairs
        push!(fac_clients[i], j)
        push!(cli_facs[j],    i)
    end
    fac_clients, cli_facs
end

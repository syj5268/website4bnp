# generate.jl
#
# Generates synthetic CFLP instances in cap-10 .txt format.
#
# Usage:
#   julia generate.jl                           # default: 4 fac, 10 clients, seed 42
#   julia generate.jl <fac> <clients> <seed>    # custom
#
# Output: toy_<fac>f_<clients>c_s<seed>.txt

using Random, Printf

function generate_cflp_txt(
    num_facilities ::Int,
    num_clients    ::Int;
    capacity       ::Float64 = 15.0,
    fixed_cost     ::Float64 = 200.0,
    coverage_prob  ::Float64 = 0.70,
    seed           ::Int     = 42,
    outfile        ::String  = "toy.txt",
)
    rng   = MersenneTwister(seed)
    added = Set{Tuple{Int,Int}}()
    pairs = Tuple{Int,Int,Float64,Float64}[]

    add_pair!(i, j) = begin
        (i, j) in added && return
        push!(added, (i, j))
        cost   = round(rand(rng) * 190 + 10; digits = 1)
        demand = Float64(rand(rng, 1:6))
        push!(pairs, (i, j, cost, demand))
    end

    # Guarantee every client has at least one valid facility
    for j in 1:num_clients
        add_pair!(rand(rng, 1:num_facilities), j)
    end

    # Guarantee every facility has at least one client (avoids empty subproblems)
    for i in 1:num_facilities
        add_pair!(i, rand(rng, 1:num_clients))
    end

    # Random additional pairs
    for i in 1:num_facilities, j in 1:num_clients
        rand(rng) < coverage_prob && add_pair!(i, j)
    end

    sort!(pairs, by = p -> (p[1], p[2]))

    open(outfile, "w") do io
        println(io, "")
        println(io, "Code  1")
        println(io, "Dimension   Fixed Cost    Capacity  ")
        @printf(io, "   %d            %.0f         %.0f   \n",
                num_clients, fixed_cost, capacity)
        println(io, "Facility  Client  Transportation Cost   Demand")
        for (i, j, c, d) in pairs
            @printf(io, "   %5d    %5d      %12.1f    %12.0f\n", i, j, c, d)
        end
    end

    println("wrote $outfile")
    println("  facilities : $num_facilities  (capacity=$(capacity), fixed_cost=$(fixed_cost))")
    println("  clients    : $num_clients")
    println("  pairs      : $(length(pairs)) / $(num_facilities * num_clients) possible")
end

if abspath(PROGRAM_FILE) == @__FILE__
    n_fac  = length(ARGS) >= 1 ? parse(Int, ARGS[1]) : 4
    n_cli  = length(ARGS) >= 2 ? parse(Int, ARGS[2]) : 10
    seed   = length(ARGS) >= 3 ? parse(Int, ARGS[3]) : 42
    outfile = joinpath(@__DIR__, "toy_$(n_fac)f_$(n_cli)c_s$(seed).txt")
    generate_cflp_txt(n_fac, n_cli; seed = seed, outfile = outfile)
end

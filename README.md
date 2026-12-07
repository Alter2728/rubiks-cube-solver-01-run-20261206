# Rubik's Cube Solver

[![make.fun](https://make.fun/badge.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A Kociemba two-phase Rubik's Cube solver for the make.fun bounty
[rubiks-cube-solver-01-run-20261206](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).

Phase-1 paths into the subgroup H (corners oriented, edges oriented, slice
edges in place) are enumerated by increasing depth, and each H state is
finished with an optimal phase-2 search, keeping the shortest total found
(min2phase style). Coordinate move tables and pruning tables are generated
deterministically at startup. Search is budgeted by a per-cube node counter
rather than the clock, so repeated runs produce identical output.

Practice-set score (kit grade-local): **667,388 / 1,000,000**
(passed 10/10, solution lengths 20 20 20 20 19 20 21 18 19 20),
against the house baseline's 585,405. Runs in ~18 s on the practice set,
inside the 60 s wall budget for the whole set.

Run locally:

    MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

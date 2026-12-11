# PID Tuning for the Two-Axis Solar Tracker

[pid_computational_optimization.m](pid_computational_optimization.m) searches for PID gains for one tracker axis at a time. It uses the selected axis's linearized transfer function to predict how the panel angle follows a one-degree step command.

## Run the search

Open this folder in MATLAB with Control System Toolbox installed. Set `eje` near the top of the script to `'X'` or `'Y'`. The supplied script selects the Y axis. Run the following command from this folder.

```matlab
pid_computational_optimization
```

## How the gains are selected

The script tests a grid of three controller parameters. It varies `K` from 0.03 to 0.07 in steps of 0.005, `a` from 0.002 to 0.008 in steps of 0.001, and `b` from 80 to 120 in steps of 10. It retains stable closed-loop responses with less than 1% overshoot and a 2% settling time below 6 s. Among those candidates, it selects the lowest peak response and uses the shortest settling time to break ties.

## Read the results

The MATLAB workspace contains the ranked candidates in `sortsolution`. Its columns are `K`, `a`, `b`, peak unit-step response, and settling time in seconds. The selected gains are `Kp = K*(a+b)`, `Ki = K*a*b`, and `Kd = K`. The script also displays the selected response's overshoot (`Mp`, percent) and settling time (`ts`, seconds).

The figure shows the first 30 s of the simulated step from 90° to 91°. The red dashed lines mark the settling band at 90.98° and 91.02°. The figure title is fixed at “X-axis step response” for both axes. The `eje` setting identifies the axis actually simulated.

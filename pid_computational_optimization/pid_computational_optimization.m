clear;
clc;
close all;

% Funcion de transferencia del eje X
A = 0.009288560942944278;
B = 21.2771924942473;
C = 172338.678608254;
N = 23750.66859616777;

t = 0:0.01:2000;
k = 0;
solution = [];

for K = 0.03:0.005:0.07

    for a = 0.002:0.001:0.008

        for b = 80:10:120

            num = [N*K N*K*(a+b) N*K*a*b];

            den = [A B C+N*K N*K*(a+b) N*K*a*b];

            % Comprobar estabilidad
            if any(real(roots(den)) >= 0)
                continue;
            end

            y = step(tf(num,den),t);

            m = max(y);

            % Tiempo de establecimiento al 2%
            j = find(abs(y-1)>0.02,1,'last');

            if isempty(j)
                ts = 0;
            elseif j == length(t)
                ts = Inf;
            else
                ts = t(j+1);
            end

            % Especificaciones de diseno
            if m < 1.01 && ts < 6

                k = k+1;

                solution(k,:) = [K a b m ts];

            end
        end
    end
end

if isempty(solution)
    error('No se encontraron soluciones factibles.');
end

solution

sortsolution = sortrows(solution,[4 5])

% Seleccionar la mejor combinacion

K = sortsolution(1,1)
a = sortsolution(1,2)
b = sortsolution(1,3)

% Constantes del controlador PID

Kp = K*(a+b)
Ki = K*a*b
Kd = K

Mp = 100*(sortsolution(1,4)-1)
ts = sortsolution(1,5)

% Respuesta al escalon

num = [N*K N*K*(a+b) N*K*a*b];

den = [A B C+N*K N*K*(a+b) N*K*a*b];

t = 0:0.01:30;

y = step(tf(num,den),t);

figure;
plot(t,90+y,'b','LineWidth',1.5);
hold on;

yline(91,'k--','Setpoint');
yline(90.98,'r--');
yline(91.02,'r--');

grid on;

title('X-axis step response');
xlabel('Time (s)');
ylabel('Panel angle (deg)');
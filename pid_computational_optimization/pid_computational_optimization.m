clear;
clc;
close all;
eje = 'Y';
switch upper(eje)
    case 'X'
        A = 0.012704764408340691;
        B = 29.10599210244742;
        C = 238305.56752505872;
        N = 27928.7536237109;

    case 'Y'
       
        A = 0.002707201248596597;
        B = 6.14126810764948;
        C = 190437.26573563233;
        N = 25002.643490529324;
    otherwise
        error('Selecciona el eje X o Y.');
end
% Desde aqui continua tu codigo original:
% t = 0:0.01:2000;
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
            j = find(abs(y-1)>0.02,1,'last');
            if isempty(j)
                ts = 0;
            elseif j == length(t)
                ts = Inf;
            else
                ts = t(j+1);
            end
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
K = sortsolution(1,1)
a = sortsolution(1,2)
b = sortsolution(1,3)
Kp = K*(a+b)
Ki = K*a*b
Kd = K
Mp = 100*(sortsolution(1,4)-1)
ts = sortsolution(1,5)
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
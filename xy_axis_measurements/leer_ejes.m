clc;
clear;
close all;
carpetaDatos = fileparts(mfilename('fullpath'));
archivoX = fullfile(carpetaDatos,'Eje_X.mat');
archivoY = fullfile(carpetaDatos,'Eje_Y.mat');

% Segundo del registro a partir del cual se grafica.
tiempoInicio = 5;

% Cada ejecución exporta a un caso nuevo dentro de esta carpeta.
carpetaFiguras = fullfile(carpetaDatos,'Figuras_Paper');


[tX, datosX] = cargarEje(archivoX,'ejeX');

[tY, datosY] = cargarEje(archivoY,'ejeY');


idxX = tX >= tiempoInicio;

if ~any(idxX)
    error('Eje_X.mat no tiene muestras desde %.3f s.',tiempoInicio);
end

tX_plot = tX(idxX);
tX_plot = tX_plot - tX_plot(1);

datosX_plot    = datosX(idxX,:);
setpointX_plot = datosX_plot(:,1);
realX_plot     = datosX_plot(:,2);

idxY = tY >= tiempoInicio;

if ~any(idxY)
    error('Eje_Y.mat no tiene muestras desde %.3f s.',tiempoInicio);
end

tY_plot = tY(idxY);
tY_plot = tY_plot - tY_plot(1);

datosY_plot    = datosY(idxY,:);
setpointY_plot = datosY_plot(:,1);
realY_plot     = datosY_plot(:,2);


%% =========================================================
% INFORMACION
% ==========================================================

disp('========================================');
disp('EJE X');
disp('========================================');

fprintf('Muestras        : %d\n',length(tX_plot));
fprintf('SetPoint inicial: %.3f grados\n',setpointX_plot(1));
fprintf('SetPoint final  : %.3f grados\n',setpointX_plot(end));
fprintf('Real inicial    : %.3f grados\n',realX_plot(1));
fprintf('Real final      : %.3f grados\n',realX_plot(end));
fprintf('Real minimo     : %.3f grados\n',min(realX_plot));
fprintf('Real maximo     : %.3f grados\n',max(realX_plot));


disp(' ');
disp('========================================');
disp('EJE Y');
disp('========================================');

fprintf('Muestras        : %d\n',length(tY_plot));
fprintf('SetPoint inicial: %.3f grados\n',setpointY_plot(1));
fprintf('SetPoint final  : %.3f grados\n',setpointY_plot(end));
fprintf('Real inicial    : %.3f grados\n',realY_plot(1));
fprintf('Real final      : %.3f grados\n',realY_plot(end));
fprintf('Real minimo     : %.3f grados\n',min(realY_plot));
fprintf('Real maximo     : %.3f grados\n',max(realY_plot));


%% =========================================================
% FIGURA DE LOS EJES X E Y - FORMATO PAPER
% ==========================================================

fig = figure('Color','w','Units','centimeters','Position',[4 2 14.5 17]);
paneles = tiledlayout(fig,2,1,'TileSpacing','compact','Padding','compact');

axX = nexttile(paneles,1);
curvasX = graficarPublicacion(axX,tX_plot,datosX_plot,'X-axis response');

axY = nexttile(paneles,2);
curvasY = graficarPublicacion(axY,tY_plot,datosY_plot,'Y-axis response');

% Elegir el eje con mas curvas para incluir todas las series en la leyenda.
axLeyenda = axX;
curvasLeyenda = curvasX;
if numel(curvasY) > numel(curvasX)
    axLeyenda = axY;
    curvasLeyenda = curvasY;
end
etiquetas = {curvasLeyenda.DisplayName};
if numel(curvasX) ~= numel(curvasY)
    etiquetas{3} = 'Simulation';
end

lgd = legend(axLeyenda,curvasLeyenda,etiquetas,'NumColumns',2, ...
    'FontName','Times New Roman','FontSize',8,'Color','w','TextColor','k', ...
    'EdgeColor',[0.35 0.35 0.35],'Box','on');
lgd.Layout.Tile = 'south';


carpetaSalida = nuevoCaso(carpetaFiguras);
archivoPDF = fullfile(carpetaSalida,'Respuesta_Ejes_XY.pdf');
archivoPNG = fullfile(carpetaSalida,'Respuesta_Ejes_XY.png');

exportgraphics(paneles,archivoPDF,'ContentType','vector','BackgroundColor','white');
exportgraphics(paneles,archivoPNG,'Resolution',600,'BackgroundColor','white');

fprintf('\nFigura generada:\n%s\n%s\n',archivoPDF,archivoPNG);


function carpetaCaso = nuevoCaso(carpetaFiguras)
    if ~isfolder(carpetaFiguras)
        [ok, detalle] = mkdir(carpetaFiguras);
        if ~ok
            error('No se pudo crear %s: %s',carpetaFiguras,detalle);
        end
    end

    entradas = dir(carpetaFiguras);
    casos = regexpi({entradas.name},'^P[_-]([0-9]+)$','tokens','once');
    numeros = cellfun(@(token) str2double(token{1}),casos(~cellfun(@isempty,casos)));
    siguiente = max([0 numeros(:).']) + 1;

    while true
        carpetaCaso = fullfile(carpetaFiguras,sprintf('P_%d',siguiente));
        % Reservar el nombre sin reutilizarlo si otra ejecución ya lo creó.
        nuevo = java.io.File(carpetaCaso);
        if nuevo.mkdir()
            return;
        end
        if ~nuevo.exists()
            error('No se pudo crear la carpeta del caso: %s',carpetaCaso);
        end
        siguiente = siguiente + 1;
    end
end

function curvas = graficarPublicacion(ax, t, datos, titulo)

    set(ax,'Color','w','XColor','k','YColor','k');
    ax.Toolbar.Visible = 'off';


    etiquetas = {'Setpoint','Measured angle','Continuous simulation','Discrete simulation'};
    estilos = {'--','-','-','-.'};
    grosores = [1.05 1.15 1.05 1.05];
    colores = [0 0 0; 0 0.37 0.63; 0.77 0.24 0.04; 0.40 0.23 0.58];
    if size(datos,2) == 3
        etiquetas{3} = 'Simulation';
    end

    hold(ax,'on');
    curvas = gobjects(1,size(datos,2));
    for k = 1:numel(curvas)
        curvas(k) = plot(ax,t,datos(:,k),estilos{k},'LineWidth',grosores(k), ...
            'Color',colores(k,:),'DisplayName',etiquetas{k});
    end

    ax.FontName = 'Times New Roman';
    ax.FontSize = 9;

    ax.LineWidth = 0.75;

    ax.TickDir = 'in';

    ax.TickLength = [0.015 0.015];

    ax.Box = 'on';

    ax.Layer = 'top';


    %% =====================================================
    % GRID SUAVE
    % =====================================================

    grid(ax,'on');

    ax.GridColor = [0.35 0.35 0.35];
    ax.GridAlpha = 0.12;
    ax.MinorGridAlpha = 0.06;

    xlabel( ...
        ax, ...
        'Time (s)', ...
        'Color','k', ...
        'FontName','Times New Roman', ...
        'FontSize',10);

    ylabel( ...
        ax, ...
        'Angle (°)', ...
        'Color','k', ...
        'FontName','Times New Roman', ...
        'FontSize',10);


    title( ...
        ax, ...
        titulo, ...
        'Color','k', ...
        'FontName','Times New Roman', ...
        'FontSize',10, ...
        'FontWeight','normal');

    xlim(ax,[0 t(end)]);


    valores = datos(:);


    minimo = min(valores);
    maximo = max(valores);

    rango = maximo - minimo;


    if rango == 0
        rango = 1;
    end


    margen = rango * 0.08;


    ylim(ax,[ ...
        minimo - margen, ...
        maximo + margen]);


    hold(ax,'off');

end


function [t, datos] = cargarEje(archivo, nombreVariable)

    %% -----------------------------------------------------
    % COMPROBAR ARCHIVO
    % ------------------------------------------------------

    if ~isfile(archivo)

        error( ...
            'No se encontro el archivo %s', ...
            archivo);

    end


    %% -----------------------------------------------------
    % CARGAR
    % ------------------------------------------------------

    S = load(archivo);

    campos = fieldnames(S);


    if isempty(campos)

        error( ...
            'El archivo %s esta vacio.', ...
            archivo);

    end


    if isfield(S,nombreVariable)
        variable = S.(nombreVariable);
    elseif numel(campos) == 1
        variable = S.(campos{1});
    else
        error('No se encontro la variable %s en %s.',nombreVariable,archivo);
    end


    %% -----------------------------------------------------
    % TIMESERIES
    % ------------------------------------------------------

    if isa(variable,'timeseries')

        t = variable.Time(:);

        datos = squeeze(variable.Data);


    %% -----------------------------------------------------
    % ESTRUCTURA
    % ------------------------------------------------------

    elseif isstruct(variable)

        if isfield(variable,'Time') && ...
           isfield(variable,'Data')

            t = variable.Time(:);

            datos = squeeze(variable.Data);


        elseif isfield(variable,'time') && ...
               isfield(variable,'signals')

            t = variable.time(:);

            datos = squeeze( ...
                variable.signals.values);

        else

            error( ...
                'No se reconoce la estructura de %s.', ...
                archivo);

        end


    %% -----------------------------------------------------
    % MATRIZ NUMERICA
    % ------------------------------------------------------

    elseif isnumeric(variable)

        datos = variable;


        if ismember(size(datos,2),[4 5])

            % Primera columna: tiempo; las restantes son las señales.

            t = datos(:,1);

            datos = datos(:,2:end);


        elseif ismember(size(datos,1),[4 5])

            t = datos(1,:)';

            datos = datos(2:end,:)';

        else

            error( ...
                'Formato numerico no reconocido en %s.', ...
                archivo);

        end


    else

        error( ...
            'Tipo de variable no reconocido en %s.', ...
            archivo);

    end


    %% -----------------------------------------------------
    % ORIENTACION
    % ------------------------------------------------------

    if size(datos,1) ~= length(t)

        if size(datos,2) == length(t)

            datos = datos.';

        end

    end


    %% -----------------------------------------------------
    % VERIFICACION
    % ------------------------------------------------------

    if size(datos,1) ~= numel(t)
        error('La cantidad de tiempos y muestras no coincide en %s.',archivo);
    end


    %% -----------------------------------------------------
    % EXTRAER
    % ------------------------------------------------------

    if size(datos,2) == 4
        % Orden guardado: continuo, discreto, experimental, referencia.
        % Orden para graficar: referencia, experimental, continuo, discreto.
        datos = datos(:,[4 3 1 2]);
    elseif size(datos,2) ~= 3
        error('Se esperaban 4 señales por eje en %s.',archivo);
    end

    % El formato anterior de 3 señales ya viene en orden de grafica.
    datos = double(datos);
    t = double(t(:));

end

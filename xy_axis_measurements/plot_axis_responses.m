function plot_axis_responses(outputRoot)
%PLOT_AXIS_RESPONSES Export the combined and individual axis response figures.
%   plot_axis_responses() writes a new run under publication_figures.
%   plot_axis_responses(outputRoot) uses the specified output folder.

    dataFolder = fileparts(mfilename('fullpath'));
    if nargin == 0
        outputRoot = fullfile(dataFolder,'publication_figures');
    end

    startTime = 75;
    xFile = fullfile(dataFolder,'Axis_X.mat');
    yFile = fullfile(dataFolder,'Axis_Y.mat');
    [xTime, xSignals] = loadAxis(xFile,'ejeX');
    [yTime, ySignals] = loadAxis(yFile,'ejeY');
    [xTime, xSignals] = selectPlotWindow(xTime,xSignals,startTime,xFile);
    [yTime, ySignals] = selectPlotWindow(yTime,ySignals,startTime,yFile);

    xTitle = 'X-axis response';
    yTitle = 'Y-axis response';
    combined = figure('Name','X- and Y-axis responses','Color','w', ...
        'Units','centimeters','Position',[4 2 14.5 17]);
    layout = tiledlayout(combined,2,1,'TileSpacing','compact','Padding','compact');
    xAxes = nexttile(layout,1);
    xCurves = plotResponse(xAxes,xTime,xSignals,xTitle);
    yAxes = nexttile(layout,2);
    yCurves = plotResponse(yAxes,yTime,ySignals,yTitle);

    legendAxes = xAxes;
    legendCurves = xCurves;
    if numel(yCurves) > numel(xCurves)
        legendAxes = yAxes;
        legendCurves = yCurves;
    end
    legendLabels = {legendCurves.DisplayName};
    if numel(xCurves) ~= numel(yCurves)
        legendLabels{3} = 'Simulation';
    end
    addResponseLegend(legendAxes,legendCurves,legendLabels);

    xFigure = plotSingleAxis(xTime,xSignals,xTitle);
    yFigure = plotSingleAxis(yTime,ySignals,yTitle);
    figures = [combined xFigure yFigure];
    names = {'xy_axis_response','x_axis_response','y_axis_response'};
    drawnow;

    outputFolder = createRunFolder(outputRoot);
    pdfFiles = fullfile(outputFolder,strcat(names,'.pdf'));
    pngFiles = fullfile(outputFolder,strcat(names,'.png'));
    try
        for k = 1:numel(figures)
            exportgraphics(figures(k),pdfFiles{k}, ...
                'ContentType','vector','BackgroundColor','white');
            exportgraphics(figures(k),pngFiles{k}, ...
                'Resolution',600,'BackgroundColor','white');
        end
    catch exportError
        for file = [pdfFiles pngFiles]
            if isfile(file{1})
                delete(file{1});
            end
        end
        rmdir(outputFolder);
        rethrow(exportError);
    end
    fprintf('Publication figures saved to\n%s\n',outputFolder);
end

function outputFolder = createRunFolder(outputRoot)
    if ~isfolder(outputRoot)
        [created, message] = mkdir(outputRoot);
        if ~created
            error('Could not create %s. %s',outputRoot,message);
        end
    end
    entries = dir(outputRoot);
    runs = regexp({entries.name},'^run_([0-9]+)$','tokens','once');
    runs = runs(~cellfun(@isempty,runs));
    runNumbers = cellfun(@(token) str2double(token{1}),runs);
    nextRun = max([0 runNumbers]) + 1;
    while true
        outputFolder = fullfile(outputRoot,sprintf('run_%03d',nextRun));
        directory = java.io.File(outputFolder);
        if directory.mkdir()
            return;
        end
        if ~directory.exists()
            error('Could not create the figure output folder %s.',outputFolder);
        end
        nextRun = nextRun + 1;
    end
end

function [time, signals] = selectPlotWindow(time,signals,startTime,file)
    retained = time >= startTime;
    if ~any(retained)
        error('%s contains no samples at or after %.3f s.',file,startTime);
    end
    time = time(retained);
    time = time - time(1);
    signals = signals(retained,:);
end

function fig = plotSingleAxis(time,signals,plotTitle)
    fig = figure('Name',plotTitle,'Color','w','Units','centimeters', ...
        'Position',[4 2 14.5 9]);
    layout = tiledlayout(fig,1,1,'TileSpacing','compact','Padding','compact');
    ax = nexttile(layout);
    curves = plotResponse(ax,time,signals,plotTitle);
    addResponseLegend(ax,curves,{curves.DisplayName});
end

function addResponseLegend(ax,curves,labels)
    responseLegend = legend(ax,curves,labels,'NumColumns',2, ...
        'FontName','Times New Roman','FontSize',8,'Color','w','TextColor','k', ...
        'EdgeColor',[0.35 0.35 0.35],'Box','on');
    responseLegend.Layout.Tile = 'south';
end

function curves = plotResponse(ax,time,signals,plotTitle)
    set(ax,'Color','w','XColor','k','YColor','k');
    ax.Toolbar.Visible = 'off';
    labels = {'Setpoint','Measured angle (encoder)','Continuous simulation','Model response'};
    styles = {'--','-','-','-.'};
    widths = [1.8 1.15 1.05 1.05];
    colors = [0 0 0; 0 0.37 0.63; 0.77 0.24 0.04; 0.40 0.23 0.58];
    if size(signals,2) == 3
        labels{3} = 'Simulation';
    end
    hold(ax,'on');
    curves = gobjects(1,size(signals,2));
    % Draw the setpoint and the measured angle on top of the model traces.
    for k = [3:numel(curves) 1 2]
        curves(k) = plot(ax,time,signals(:,k),styles{k},'LineWidth',widths(k), ...
            'Color',colors(k,:),'DisplayName',labels{k});
    end
    ax.FontName = 'Times New Roman';
    ax.FontSize = 9;
    ax.LineWidth = 0.75;
    ax.TickDir = 'in';
    ax.TickLength = [0.015 0.015];
    ax.Box = 'on';
    ax.Layer = 'top';
    grid(ax,'on');
    ax.GridColor = [0.35 0.35 0.35];
    ax.GridAlpha = 0.12;
    ax.MinorGridAlpha = 0.06;

    xlabel(ax,'Time (s)','Color','k','FontName','Times New Roman','FontSize',10);
    ylabel(ax,'Angle (deg)','Color','k','FontName','Times New Roman','FontSize',10);
    title(ax,plotTitle,'Color','k','FontName','Times New Roman', ...
        'FontSize',10,'FontWeight','normal');

    if time(end) > 0
        xlim(ax,[0 time(end)]);
    end
    lowerAngle = min(signals(:));
    upperAngle = max(signals(:));
    angleRange = upperAngle - lowerAngle;
    if angleRange == 0
        angleRange = 1;
    end
    margin = angleRange * 0.08;
    ylim(ax,[lowerAngle - margin, upperAngle + margin]);
    hold(ax,'off');
end

function [time, signals] = loadAxis(file,variableName)
    if ~isfile(file)
        error('Data file not found. %s',file);
    end
    stored = load(file);
    names = fieldnames(stored);
    if isfield(stored,variableName)
        axisData = stored.(variableName);
    elseif numel(names) == 1
        axisData = stored.(names{1});
    else
        error('Could not find the variable %s in %s.',variableName,file);
    end

    if isa(axisData,'timeseries')
        time = axisData.Time(:);
        signals = squeeze(axisData.Data);
    elseif isstruct(axisData)
        if isfield(axisData,'Time') && isfield(axisData,'Data')
            time = axisData.Time(:);
            signals = squeeze(axisData.Data);
        elseif isfield(axisData,'time') && isfield(axisData,'signals')
            time = axisData.time(:);
            signals = squeeze(axisData.signals.values);
        else
            error('Unsupported data structure in %s.',file);
        end
    elseif isnumeric(axisData)
        if ismember(size(axisData,2),[4 5])
            time = axisData(:,1);
            signals = axisData(:,2:end);
        elseif ismember(size(axisData,1),[4 5])
            time = axisData(1,:).';
            signals = axisData(2:end,:).';
        else
            error('Unsupported numeric data layout in %s.',file);
        end
    else
        error('Unsupported data type in %s.',file);
    end

    if size(signals,1) ~= numel(time) && size(signals,2) == numel(time)
        signals = signals.';
    end
    if size(signals,1) ~= numel(time)
        error('The time and signal sample counts differ in %s.',file);
    end
    if size(signals,2) == 4
        % The supplied files store simulation, encoder, setpoint, and model.
        signals = signals(:,[3 2 1 4]);
    elseif size(signals,2) ~= 3
        error('Expected three or four signals in %s.',file);
    end
    signals = double(signals);
    time = double(time(:));
end

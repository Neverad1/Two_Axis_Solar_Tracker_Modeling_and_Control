clc;
clear;
close all;

%% =========================================================
% CONFIGURATION
% ==========================================================
scriptFolder = fileparts(mfilename('fullpath'));
csvFile = fullfile(scriptFolder,'CSV','Solar_Tracker_Data (1) (1).csv');
outputRoot = fullfile(scriptFolder,'Figuras_Paper');
startTime = 0; % Seconds from the first CSV sample; use 10 to skip startup.
endTime = duration(14,30,0); % Local time; include samples up to 14:30:00.
exportFigures = true;

%% =========================================================
% READ CSV AND BUILD ELAPSED TIME
% ==========================================================
if ~isfile(csvFile)
    error('CSV file not found: %s',csvFile);
end
opts = detectImportOptions(csvFile,'VariableNamingRule','preserve');
opts = setvartype(opts,{'Date','Time'},'string');
data = readtable(csvFile,opts);
if isempty(data)
    error('The CSV file contains no samples.');
end
timestamps = datetime(data.Date + " " + data.Time, ...
    'InputFormat','yyyy-MM-dd HH:mm:ss');
if any(isnat(timestamps))
    error('The CSV contains invalid dates or times.');
end
[timestamps,order] = sort(timestamps);
data = data(order,:);
t = seconds(timestamps - timestamps(1));
keep = t >= startTime & timeofday(timestamps) <= endTime;
if ~any(keep)
    error('No samples available between the configured start and end times.');
end
data = data(keep,:);
timestamps = timestamps(keep);
t = t(keep);
t = t - t(1);

%% =========================================================
% SIGNALS AND FIGURES
% ==========================================================
% Setpoint column, measured column, figure title, output filename.
responses = {
    'Setpoint_Motor_X_Tilt_deg', 'Real_Motor_X_Tilt_deg', 'X-axis tilt response', 'X_Axis_Response';
    'Setpoint_Motor_Y_Roll_deg', 'Real_Motor_Y_Roll_deg', 'Y-axis roll response', 'Y_Axis_Response'
};
requiredSolarColumns = {'Sun_Azimuth_deg','Panel_Azimuth_deg', ...
    'Sun_Zenith_deg','Panel_Zenith_deg','Incidence_Angle_deg','Latitude'};
columns = [reshape(responses(:,1:2),1,[]), requiredSolarColumns];
for k = 1:numel(columns)
    column = columns{k};
    if ~ismember(column,data.Properties.VariableNames)
        error('Required CSV column missing: %s',column);
    end
    if ~isnumeric(data.(column)) || ~any(isfinite(data.(column)))
        error('Column %s must contain finite numeric samples.',column);
    end
end

fprintf('CSV: %s\nSamples: %d\nDuration: %.1f s\n',csvFile,height(data),t(end));

firstHour = dateshift(timestamps(1),'start','hour');
firstTick = firstHour + minutes(30 * ceil(minutes(timestamps(1) - firstHour) / 30));
localTicks = firstTick:minutes(30):timestamps(end);

motorFigures = gobjects(1,size(responses,1));
for k = 1:size(responses,1)
    setpoint = data.(responses{k,1});
    measured = data.(responses{k,2});
    [motorFigures(k),ax] = comparisonPlot(timestamps,setpoint,measured,responses{k,3}, ...
        'Local time','Angle (deg)',{'Setpoint','Measured angle'},[0 0.37 0.63]);
    if numel(localTicks) >= 2 && numel(localTicks) <= 12
        xticks(ax,localTicks);
    end
end

% Keep the two azimuth curves on the same continuous angular branch.
azimuthError = mod(data.Panel_Azimuth_deg - data.Sun_Azimuth_deg + 180,360) - 180;
solarAzimuth = data.Sun_Azimuth_deg;
validAzimuth = isfinite(solarAzimuth);
solarAzimuth(~validAzimuth) = NaN;
solarAzimuth(validAzimuth) = rad2deg(unwrap(deg2rad(solarAzimuth(validAzimuth))));
panelAzimuth = solarAzimuth + azimuthError;
azimuthFig = comparisonPlot(timestamps,solarAzimuth,panelAzimuth, ...
    'Panel azimuth tracking','Local time','Unwrapped centered azimuth (deg)', ...
    {'Solar azimuth reference','Panel azimuth'},[0.70 0.38 0.02]);

zenithFig = comparisonPlot(timestamps,data.Sun_Zenith_deg,data.Panel_Zenith_deg, ...
    'Panel zenith tracking','Local time','Zenith angle (deg)', ...
    {'Solar zenith reference','Panel zenith'},[0.76 0.25 0.05]);

incidenceFig = incidencePlot(timestamps,data.Incidence_Angle_deg);
sunDirection = unitDirection(data.Sun_Azimuth_deg,data.Sun_Zenith_deg,data.Latitude);
panelNormal = unitDirection(data.Panel_Azimuth_deg,data.Panel_Zenith_deg,data.Latitude);
orientationFig = orientationPlot(sunDirection,panelNormal);

if exportFigures
    outputFolder = newCase(outputRoot);
    figures = [motorFigures, azimuthFig, zenithFig, incidenceFig];
    names = [responses(:,4).', {'Azimuth_Comparison','Zenith_Comparison', ...
        'Incidence_Tracking_Error'}];
    for k = 1:numel(figures)
        saveFigure(figures(k),outputFolder,names{k});
    end
    saveOrientationFigure(orientationFig,outputFolder);
    fprintf('\n%d figures exported as PDF and PNG to:\n%s\n',numel(figures)+1,outputFolder);
end

%% =========================================================
% PUBLICATION STYLE (MATCHES leer_ejes.m)
% ==========================================================
function [fig,ax] = comparisonPlot(t,reference,measured,plotTitle,xLabel,yLabel,labels,color)
    [fig,ax] = publicationAxes(plotTitle);
    hold(ax,'on');
    measuredLine = plot(ax,t,measured,'-','Color',color,'LineWidth',1.15);
    % Draw the thinner dashed reference last so both curves show when they overlap.
    referenceLine = plot(ax,t,reference,'--k','LineWidth',0.8);
    labelAxis(ax,xLabel,yLabel);
    formatTimeAxis(ax,t);
    fitAngleLimits(ax,[reference; measured]);
    styleLegend(ax,[referenceLine measuredLine],labels,2);
    hold(ax,'off');
end

function fig = incidencePlot(t,incidence)
    [fig,ax] = publicationAxes('Incidence angle (total tracking error)');
    hold(ax,'on');
    line = plot(ax,t,incidence,'Color',[0.35 0.55 0.12],'LineWidth',1.15);
    labelAxis(ax,'Local time','Incidence angle (deg)');
    formatTimeAxis(ax,t);
    fitAngleLimits(ax,[0; incidence]);
    limits = ylim(ax);
    ylim(ax,[0 limits(2)]);
    styleLegend(ax,line,{'Incidence angle'},1);
    minimum = min(incidence(isfinite(incidence)));
    text(ax,0.035,0.94,sprintf('Minimum: %.4f deg',minimum), ...
        'Units','normalized','VerticalAlignment','top', ...
        'FontName','Times New Roman','FontSize',8,'Color','k','Margin',3, ...
        'BackgroundColor','w','EdgeColor',[0.75 0.75 0.75]);
    hold(ax,'off');
end

function xyz = unitDirection(centeredAzimuth,zenith,latitude)
    % The CSV convention is -azimuth in the south and azimuth - 180 in the north.
    azimuth = centeredAzimuth + 180;
    southern = latitude < 0;
    azimuth(southern) = -centeredAzimuth(southern);
    azimuth(~isfinite(latitude)) = NaN;
    xyz = [sind(zenith).*sind(azimuth), sind(zenith).*cosd(azimuth), cosd(zenith)];
end

function fig = orientationPlot(sunDirection,panelNormal)
    [fig,ax] = publicationAxes('Solar and panel orientation in 3D');
    pageSize = [212 219]; % Page size of the paper's 14_trajectory_3d.pdf in points.
    fig.Units = 'points';
    fig.Position(3:4) = pageSize;
    % MATLAB rounds the PDF page up to whole points after converting units.
    printSize = pageSize - 0.01;
    set(fig,'PaperUnits','points','PaperSize',printSize, ...
        'PaperPositionMode','manual','PaperPosition',[0 0 printSize]);
    set(ax,'Position',[0.10 0.10 0.83 0.83],'Box','off','FontSize',6.5, ...
        'LineWidth',0.5,'TickLength',[0.010 0.010]);
    ax.Title.FontSize = 8;
    ax.Title.FontWeight = 'bold';

    north = [sunDirection(:,2); panelNormal(:,2)];
    north = north(isfinite(north));
    northCenter = 0;
    northHalfSpan = 0.3;
    if ~isempty(north)
        northCenter = round(0.5*(min(north) + max(north)),1);
        northHalfSpan = max(northHalfSpan,max(abs(north - northCenter)) + 0.05);
    end

    hold(ax,'on');
    northSouth = plot3(ax,[0 0],northCenter + [-0.17 0.17],[0 0],'-k','LineWidth',0.65);
    panelLine = plot3(ax,panelNormal(:,1),panelNormal(:,2),panelNormal(:,3), ...
        '--','Color',[0 0.37 0.63],'LineWidth',0.9);
    sunLine = plot3(ax,sunDirection(:,1),sunDirection(:,2),sunDirection(:,3), ...
        ':','Color',[0.78 0.22 0.12],'LineWidth',0.85);
    labelAxis(ax,'East (x)','North (y)');
    zlabel(ax,'Up (z)','Color','k','FontName','Times New Roman');
    set([ax.XLabel ax.YLabel ax.ZLabel],'FontSize',7);
    xlim(ax,[-1 1]);
    ylim(ax,northCenter + northHalfSpan*[-1 1]);
    zlim(ax,[min([0; sunDirection(:,3); panelNormal(:,3)]) 1]);
    xticks(ax,-1:0.2:1);
    yticks(ax,-1:0.2:1);
    ytickangle(ax,0);
    zticks(ax,-1:0.2:1);
    daspect(ax,[1 1 1]);
    camproj(ax,'orthographic');
    view(ax,[-127 33]);
    lgd = legend(ax,[sunLine panelLine northSouth], ...
        {'Sun direction (reference)','Panel normal (measured)','North-south axis'}, ...
        'Location','northeast','FontName','Times New Roman','FontSize',6, ...
        'Color','w','TextColor','k','EdgeColor',[0.55 0.55 0.55]);
    lgd.ItemTokenSize = [12 6];
    hold(ax,'off');
end

function [fig,ax] = publicationAxes(plotTitle)
    fig = figure('Color','w','Units','centimeters', ...
        'Position',[4 4 14.5 8.5],'Name',plotTitle,'NumberTitle','off');
    ax = axes('Parent',fig,'Color','w','XColor','k','YColor','k','ZColor','k');
    ax.Toolbar.Visible = 'off';
    set(ax,'FontName','Times New Roman','FontSize',9, ...
        'LineWidth',0.75,'TickDir','in','TickLength',[0.015 0.015], ...
        'Box','on','Layer','top');
    grid(ax,'on');
    ax.GridColor = [0.35 0.35 0.35];
    ax.GridAlpha = 0.12;
    ax.MinorGridAlpha = 0.06;
    title(ax,plotTitle,'FontName','Times New Roman', ...
        'FontSize',10,'FontWeight','normal','Color','k');
end

function labelAxis(ax,xLabel,yLabel)
    xlabel(ax,xLabel,'Color','k','FontName','Times New Roman','FontSize',10);
    ylabel(ax,yLabel,'Color','k','FontName','Times New Roman','FontSize',10);
end

function styleLegend(ax,lines,labels,columns)
    lgd = legend(ax,lines,labels,'Location','southoutside','NumColumns',columns);
    set(lgd,'FontName','Times New Roman','FontSize',8,'Color','w', ...
        'TextColor','k','EdgeColor',[0.35 0.35 0.35],'Box','on');
    set(ax,'LooseInset',max(get(ax,'TightInset'),0.02));
end

function formatTimeAxis(ax,t)
    if isdatetime(t)
        xlim(ax,[t(1) max(t(end),t(1)+seconds(1))]);
        if dateshift(t(1),'start','day') == dateshift(t(end),'start','day')
            xtickformat(ax,'HH:mm');
        else
            xtickformat(ax,'dd MMM HH:mm');
        end
    else
        xlim(ax,[0 max(t(end),1)]);
    end
end

function fitAngleLimits(ax,values)
    finiteValues = values(isfinite(values));
    low = min(finiteValues);
    high = max(finiteValues);
    span = high - low;
    if span == 0
        span = 1;
    end
    ylim(ax,[low - 0.08*span, high + 0.08*span]);
end

function saveFigure(fig,folder,name)
    exportgraphics(fig,fullfile(folder,[name '.pdf']), ...
        'ContentType','vector','BackgroundColor','white');
    exportgraphics(fig,fullfile(folder,[name '.png']), ...
        'Resolution',600,'BackgroundColor','white');
end

function saveOrientationFigure(fig,folder)
    output = fullfile(folder,'Solar_Panel_Orientation_3D');
    print(fig,[output '.pdf'],'-dpdf','-vector');
    print(fig,[output '.png'],'-dpng','-r600');
end

function folder = newCase(root)
    if ~isfolder(root)
        [ok,message] = mkdir(root);
        if ~ok
            error('Could not create output directory: %s',message);
        end
    end
    entries = dir(root);
    tokens = regexp({entries([entries.isdir]).name},'^P_(\d+)$','tokens','once');
    tokens = tokens(~cellfun(@isempty,tokens));
    numbers = cellfun(@(x) str2double(x{1}),tokens);
    next = max([0 numbers(:).']) + 1;
    folder = fullfile(root,sprintf('P_%d',next));
    [ok,message] = mkdir(folder);
    if ~ok
        error('Could not create output directory: %s',message);
    end
end

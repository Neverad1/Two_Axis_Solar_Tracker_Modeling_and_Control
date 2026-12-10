modelFolder = fileparts(mfilename('fullpath'));
if exist('Link','class') ~= 8 || exist('SerialLink','class') ~= 8
    toolboxFolder = fullfile(modelFolder,'rvctools');
    assert(isfile(fullfile(toolboxFolder,'startup_rvc.m')), ...
        'Robotics Toolbox was not found at: %s',toolboxFolder);
    run(fullfile(toolboxFolder,'startup_rvc.m'));
end
clear L

% DH order: joint 1 = motor Y, joint 2 = motor X.
% First-axis height 60 cm; axis separation a1=4.5 cm.
T01 = trackerMount(); % Same geographic orientation as RectAnim.

L(1) = Link([0 0 4.5 -pi/2 0 0]);
L(2) = Link([0 0 0    0    0 pi/2]);
L(1).flip = true;
L(2).flip = true;
angleRangeDeg = [0 180];
L(1).qlim = angleRangeDeg*pi/180;
L(2).qlim = angleRangeDeg*pi/180;
robot = SerialLink(L,'name','Solar tracker','comment','UNSA');
robot.base = T01;
robot.plotopt = {'workspace',[-60 60 -60 60 0 120], ...
    'notiles','noshadow','nojoints','nobase','nowrist','noname'};

sun = [0;0;1];
sun = sun/norm(sun);
localNormal = [1;0;0;0]; % Retain the original local-normal convention.
sunHomogeneous = [sun;0];
incidenceCosine = @(r,q) sunHomogeneous.'*double(r.fkine(q))*localNormal;
incidenceDeg = @(r,q) acosd(max(-1,min(1,incidenceCosine(r,q))));
q0 = [90 90]*pi/180; % [motor Y, motor X]; horizontal panel.

fig = figure('Name','Panel Tracker - DH and STL','NumberTitle','off', ...
    'Color','w','Position',[100 80 1200 800]);
robot.plot(q0);
ax = gca;
hold(ax,'on');
stl = mountSTL(ax,robot,q0,modelFolder);
updateCallback = @(r,q) updateSTL(r,q,stl,ax,incidenceDeg);
robot.teach(q0,'callback',updateCallback);
updateCallback(robot,q0);
axis(ax,'equal');
configureGeographicView(ax);
grid(ax,'on');
set(ax,'Color','w','XColor',[.2 .2 .2],'YColor',[.2 .2 .2], ...
    'ZColor',[.2 .2 .2],'GridAlpha',.15);
camlight(ax,'headlight'); camlight(ax,'right');
drawnow;
sliders = findall(fig,'Type','uicontrol','Style','slider');
set(sliders,'SliderStep',[1 10]/diff(angleRangeDeg));
arrangeMotorControls(fig);
% q = deg2rad([motor_Y, motor_X]); robot.animate(q); updateCallback(robot,q).
setappdata(fig,'PanelTrackerSTL',stl);
setappdata(fig,'PanelTrackerUpdate',updateCallback);

function arrangeMotorControls(fig)
    % Move each complete control row: X above Y, retaining its joint callback.
    labelY = findall(fig,'Type','uicontrol','Style','text','String','q1');
    labelX = findall(fig,'Type','uicontrol','Style','text','String','q2');
    set(labelY,'String','Y');
    set(labelX,'String','X');
    rowY = [labelY;findall(fig,'Tag','Slider1');findall(fig,'Tag','Edit1')];
    rowX = [labelX;findall(fig,'Tag','Slider2');findall(fig,'Tag','Edit2')];
    for k = 1:numel(rowY)
        posY = get(rowY(k),'Position');
        posX = get(rowX(k),'Position');
        yY = posY(2);
        posY(2) = posX(2);
        posX(2) = yY;
        set(rowY(k),'Position',posY);
        set(rowX(k),'Position',posX);
    end
end

function stl = mountSTL(ax,r,qref,folder)
    scale = 0.1; % Convert STL millimeters to model centimeters.
    base = double(r.base);
    [~,mountRotation] = trackerMount();
    T2ref = base*double(r.links(1).A(qref(1)));
    T3ref = double(r.fkine(qref));
    stl.g1 = hgtransform('Parent',ax);
    stl.g2 = hgtransform('Parent',ax);

    [F,V] = readSTLMesh(fullfile(folder,'PERFIL DE ACERO INOX v6.stl'));
    % Center of the 25.4 mm square tube; its upper opening is at z=0.
    % The CAD ground is at -600 mm and maps to z=0 cm.
    baseCenter = [12.7 12.7 0];
    RbaseCAD = [0 -1 0;1 0 0;0 0 1]; % Same orientation as RectAnim.
    Vbase = (mountRotation*RbaseCAD*(scale*(V-baseCenter)).').'+base(1:3,4).';
    stl.base = drawPart(ax,F,Vbase,[0.60 0.62 0.65]);

    [F,V] = readSTLMesh(fullfile(folder,'Eje_1.stl'));
    % Rotation-hole center, also used by RectAnim.
    stl.cadPivot1 = [0 0 260];
    % Rotate the CAD reference together with the mounting base.
    V1 = (T2ref(1:3,1:3).'*mountRotation*(scale*(V-stl.cadPivot1)).').';
    stl.axis1 = drawPart(stl.g1,F,V1,[0.64 0.66 0.69]);

    [F,V] = readSTLMesh(fullfile(folder,'Eje_2.stl'));
    % RectAnim uses Rx(90)*pCAD = [-30;10;-80].
    % Retain the axial coordinate of -10 mm.
    stl.cadPivot2 = [-30 -80 -10];
    % CAD bearing axis: Z. At qref, axis 2 is parallel to geographic Y.
    % The CAD front face (+Y) points upward at qref (Rx(90), RectAnim).
    % Matches the original Panel_Tracker local normal +x3.
    Rcad2 = [1 0 0;0 0 -1;0 1 0];
    V2 = (T3ref(1:3,1:3).'*mountRotation*Rcad2*(scale*(V-stl.cadPivot2)).').';
    stl.axis2 = drawPart(stl.g2,F,V2,[0.65 0.70 0.76]);
    % Apply blue only to the front surface of the panel.
    faceCenters = (V(F(:,1),:)+V(F(:,2),:)+V(F(:,3),:))/3;
    faceColors = repmat([0.65 0.70 0.76],size(F,1),1);
    frontFaces = faceCenters(:,2)>-10;
    faceColors(frontFaces,:) = repmat([0.08 0.23 0.40],nnz(frontFaces),1);
    set(stl.axis2,'FaceColor','flat','FaceVertexCData',faceColors);

    % Use the confirmed physical axis separation.
    stl.axisSeparationCm = r.links(1).a;
    stl.marker1 = plot3(ax,0,0,60,'o','Color',[0.8 0.1 0.1], ...
        'MarkerFaceColor',[0.8 0.1 0.1],'MarkerSize',5);
    stl.marker2 = plot3(ax,T3ref(1,4),T3ref(2,4),T3ref(3,4),'o','Color',[0.1 0.6 0.1], ...
        'MarkerFaceColor',[0.1 0.6 0.1],'MarkerSize',5);
end

function updateSTL(r,q,stl,ax,incidenceDeg)
    if ~isgraphics(ax) || ~isgraphics(stl.g1), return; end
    Tbase = double(r.base);
    T2 = Tbase*double(r.links(1).A(q(1)));
    T3 = double(r.fkine(q));
  
    T1 = T2;
    T1(1:3,4) = Tbase(1:3,4);
    set(stl.g1,'Matrix',T1);
    set(stl.g2,'Matrix',T3);
    set(stl.marker1,'XData',T1(1,4),'YData',T1(2,4),'ZData',T1(3,4));
    set(stl.marker2,'XData',T3(1,4),'YData',T3(2,4),'ZData',T3(3,4));
    title(ax,sprintf('Motor X = %.0f%c | Motor Y = %.0f%c | Incidence = %.1f%c', ...
        rad2deg(q(2)),176,rad2deg(q(1)),176,incidenceDeg(r,q),176), ...
        'Color',[.15 .15 .15]);
    drawnow limitrate;
end

function h = drawPart(parent,F,V,color)
    h = patch('Parent',parent,'Faces',F,'Vertices',V, ...
        'FaceColor',color,'EdgeColor','none','FaceLighting','gouraud', ...
        'AmbientStrength',0.35,'DiffuseStrength',0.75, ...
        'SpecularStrength',0.5,'SpecularExponent',25);
end

function [F,V] = readSTLMesh(filename)
    assert(isfile(filename),'STL file not found: %s',filename);
    TR = stlread(filename);
    assert(isa(TR,'triangulation'), ...
        'MATLAB stlread with triangulation output is required.');
    F = TR.ConnectivityList;
    V = TR.Points;
end

function configureGeographicView(ax)
    % Geographic view and cardinal labels are defined within this file.
    wasHeld = ishold(ax);
    hold(ax,'on');
    set(ax,'XDir','normal','YDir','normal','ZDir','normal');
    % Compensate the geographic-frame rotation to preserve the original view.
    view(ax,[40 25]);
    xlabel(ax,'X: North (+) / South (-) [cm]');
    ylabel(ax,'Y: West (+) / East (-) [cm]');
    zlabel(ax,'Z / Up [cm]');
    delete(findall(ax,'Tag','TrackerCardinalPoints'));
    directions = [0 -1;1 0;0 1;-1 0]; % E, N, W, S.
    labels = {'E','N','W','S'};
    for k = 1:4
        d = directions(k,:);
        quiver3(ax,0,0,0.8,52*d(1),52*d(2),0,0, ...
            'Color',[.15 .18 .23],'LineWidth',1.3,'MaxHeadSize',0.15, ...
            'HandleVisibility','off','Tag','TrackerCardinalPoints');
        text(ax,58*d(1),58*d(2),1.5,labels{k}, ...
            'FontSize',13,'FontWeight','bold','Color',[.1 .13 .2], ...
            'HorizontalAlignment','center','VerticalAlignment','bottom', ...
            'HandleVisibility','off','Tag','TrackerCardinalPoints');
    end
    if ~wasHeld
        hold(ax,'off');
    end
end

function [Tbase,mountRotation] = trackerMount()
    % Geographic frame: +X north, +Y west, +Z up; first axis at 60 cm.
    mountRotation = [-1 0 0;0 -1 0;0 0 1];
    originalBaseRotation = [0 0 -1;1 0 0;0 -1 0];
    Tbase = [mountRotation*originalBaseRotation [0;0;60];0 0 0 1];
end

classdef RectAnim < matlab.System
    properties (Access = private)
        fig
        ax
        g1
        g2
        marker1
        marker2
        sunRay
        panelNormal
        sunMarker
    end

    methods (Access = protected)
        function setupImpl(obj)
            folder = fileparts(mfilename('fullpath'));
            scale = 0.1; % Convert STL millimeters to centimeters.
            [Tbase,T2ref,T3ref] = obj.pose(90,90);
            [~,mountRotation] = RectAnim.trackerMount();

            obj.fig = figure('Name','Panel Tracker - Simulink and STL', ...
                'NumberTitle','off','Color','w','Position',[100 80 1200 800]);
            obj.ax = axes('Parent',obj.fig);
            hold(obj.ax,'on');
            obj.g1 = hgtransform('Parent',obj.ax);
            obj.g2 = hgtransform('Parent',obj.ax);

            [F,V] = obj.readSTLMesh(fullfile(folder,'PERFIL DE ACERO INOX v6.stl'));
            RbaseCAD = [0 -1 0;1 0 0;0 0 1];
            Vbase = (mountRotation*RbaseCAD*(scale*(V-[12.7 12.7 0])).').'+Tbase(1:3,4).';
            obj.drawPart(obj.ax,F,Vbase,[0.60 0.62 0.65]);

            [F,V] = obj.readSTLMesh(fullfile(folder,'Eje_1.stl'));
            V1 = (T2ref(1:3,1:3).'*mountRotation*(scale*(V-[0 0 260])).').';
            obj.drawPart(obj.g1,F,V1,[0.64 0.66 0.69]);

            [F,V] = obj.readSTLMesh(fullfile(folder,'Eje_2.stl'));
            Rcad2 = [1 0 0;0 0 -1;0 1 0];
            V2 = (T3ref(1:3,1:3).'*mountRotation*Rcad2*(scale*(V-[-30 -80 -10])).').';
            panel = obj.drawPart(obj.g2,F,V2,[0.65 0.70 0.76]);
            faceCenters = (V(F(:,1),:)+V(F(:,2),:)+V(F(:,3),:))/3;
            faceColors = repmat([0.65 0.70 0.76],size(F,1),1);
            frontFaces = faceCenters(:,2)>-10;
            faceColors(frontFaces,:) = repmat([0.08 0.23 0.40],nnz(frontFaces),1);
            set(panel,'FaceColor','flat','FaceVertexCData',faceColors);

            obj.marker1 = plot3(obj.ax,0,0,60,'o','Color',[0.8 0.1 0.1], ...
                'MarkerFaceColor',[0.8 0.1 0.1],'MarkerSize',5);
            obj.marker2 = plot3(obj.ax,T3ref(1,4),T3ref(2,4),T3ref(3,4),'o', ...
                'Color',[0.1 0.6 0.1],'MarkerFaceColor',[0.1 0.6 0.1],'MarkerSize',5);

            % The solar ray points toward the panel; the normal starts at its pivot.
            % The solar-marker distance is illustrative and represents a direction, not an orbit.
            obj.sunRay = quiver3(obj.ax,0,0,0,0,0,0,0, ...
                'Color',[0.90 0.55 0.05],'LineWidth',2,'MaxHeadSize',0.3, ...
                'Tag','RectAnimSunRay','DisplayName','Sun rays');
            obj.panelNormal = quiver3(obj.ax,0,0,0,0,0,0,0, ...
                'Color',[0.1 0.6 0.1],'LineWidth',2,'MaxHeadSize',0.3, ...
                'Tag','RectAnimPanelNormal','DisplayName','Panel normal');
            obj.sunMarker = plot3(obj.ax,0,0,0,'o','MarkerSize',12, ...
                'Color',[0.90 0.55 0.05],'MarkerFaceColor',[1 0.8 0.1], ...
                'Tag','RectAnimSun');
            legend(obj.ax,[obj.sunRay obj.panelNormal], ...
                'Location','northeast','AutoUpdate','off');

            axis(obj.ax,'equal');
            axis(obj.ax,[-60 60 -60 60 0 120]);
            RectAnim.configureGeographicView(obj.ax);
            grid(obj.ax,'on');
            set(obj.ax,'Color','w','XColor',[.2 .2 .2],'YColor',[.2 .2 .2], ...
                'ZColor',[.2 .2 .2],'GridAlpha',.15);
            camlight(obj.ax,'headlight');
            camlight(obj.ax,'right');
            obj.updateScene(90,90,0,0);
        end

        function stepImpl(obj,theta_x,theta_y,sun_azimuth_deg,sun_zenith_deg)
            if isempty(obj.ax) || ~isgraphics(obj.ax) || ~isgraphics(obj.g1) ...
                    || ~isgraphics(obj.g2)
                return;
            end
            obj.updateScene(theta_x,theta_y,sun_azimuth_deg,sun_zenith_deg);
            drawnow limitrate;
        end

        function validateInputsImpl(~,theta_x,theta_y,sun_azimuth_deg,sun_zenith_deg)
            validateattributes(theta_x,{'numeric'},{'real','finite','scalar'},'RectAnim','theta_x');
            validateattributes(theta_y,{'numeric'},{'real','finite','scalar'},'RectAnim','theta_y');
            validateattributes(sun_azimuth_deg,{'numeric'},{'real','finite','scalar'}, ...
                'RectAnim','sun_azimuth_deg');
            validateattributes(sun_zenith_deg,{'numeric'},{'real','finite','scalar','>=',0,'<=',180}, ...
                'RectAnim','sun_zenith_deg');
        end

        function num = getNumInputsImpl(~)
            num = 4;
        end

        function [name1,name2,name3,name4] = getInputNamesImpl(~)
            name1 = 'theta_x';
            name2 = 'theta_y';
            name3 = 'sun_azimuth_deg';
            name4 = 'sun_zenith_deg';
        end

        function icon = getIconImpl(~)
            icon = 'RectAnim';
        end

        function releaseImpl(obj)
            if ~isempty(obj.fig) && isgraphics(obj.fig)
                close(obj.fig);
            end
        end
    end

    methods (Access = private)
        function updateScene(obj,theta_x,theta_y,sun_azimuth_deg,sun_zenith_deg)
            [Tbase,T2,T3] = obj.pose(theta_x,theta_y);
            % The frame rotates about the first-axis origin, at z=60 cm.
            T1 = T2;
            T1(1:3,4) = Tbase(1:3,4);
            set(obj.g1,'Matrix',T1);
            set(obj.g2,'Matrix',T3);
            set(obj.marker1,'XData',T1(1,4),'YData',T1(2,4),'ZData',T1(3,4));
            set(obj.marker2,'XData',T3(1,4),'YData',T3(2,4),'ZData',T3(3,4));
            % SPA uses north/east/up. Here north=+X, east=-Y, up=+Z.
            azimuth = mod(double(sun_azimuth_deg),360);
            zenith = double(sun_zenith_deg);
            sun = [sind(zenith)*cosd(azimuth); ...
                  -sind(zenith)*sind(azimuth);cosd(zenith)];
            normal = T3(1:3,1); % Local +X is the front-facing panel normal.
            incidence = acosd(max(-1,min(1,dot(sun,normal))));
            origin = T3(1:3,4);
            toSun = 55*sun;
            normalArrow = 25*normal;
            sunPosition = origin+toSun;
            set(obj.sunRay,'XData',sunPosition(1),'YData',sunPosition(2),'ZData',sunPosition(3), ...
                'UData',-toSun(1),'VData',-toSun(2),'WData',-toSun(3));
            set(obj.panelNormal,'XData',origin(1),'YData',origin(2),'ZData',origin(3), ...
                'UData',normalArrow(1),'VData',normalArrow(2),'WData',normalArrow(3));
            set(obj.sunMarker,'XData',sunPosition(1),'YData',sunPosition(2),'ZData',sunPosition(3));
            statusText = '';
            if zenith > 90
                statusText = ' | Sun below the horizon';
            end
            title(obj.ax,sprintf(['Motor X = %.0f%c | Motor Y = %.0f%c | Incidence = %.1f%c\n' ...
                'Sun: Azimuth = %.1f%c | Zenith = %.1f%c%s'], ...
                theta_x,176,theta_y,176,incidence,176, ...
                azimuth,176,zenith,176,statusText),'Color',[.15 .15 .15]);
        end
    end

    methods (Static, Access = private)
        function [Tbase,mountRotation] = trackerMount()
            % Geographic frame: +X north, +Y west, +Z up; first axis at 60 cm.
            mountRotation = [-1 0 0;0 -1 0;0 0 1];
            originalBaseRotation = [0 0 -1;1 0 0;0 -1 0];
            Tbase = [mountRotation*originalBaseRotation [0;0;60];0 0 0 1];
        end

        function configureGeographicView(ax)
            % Geographic view and cardinal labels are defined within this class.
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

        function [Tbase,T2,T3] = pose(theta_x,theta_y)
            % Standard DH: a1=4.5 cm, alpha1=-pi/2, offset2=pi/2, flip=true.
            % Joint 1 = motor Y; joint 2 = motor X. Inputs remain [X, Y].
   
            Tbase = RectAnim.trackerMount();
            A1 = RectAnim.dh(-deg2rad(double(theta_y)),4.5,-pi/2);
            A2 = RectAnim.dh(pi/2-deg2rad(double(theta_x)),0,0);
            T2 = Tbase*A1;
            T3 = T2*A2;
        end

        function A = dh(theta,a,alpha)
            ct = cos(theta); st = sin(theta);
            ca = cos(alpha); sa = sin(alpha);
            A = [ct -st*ca st*sa a*ct; ...
                 st ct*ca -ct*sa a*st; ...
                 0 sa ca 0;0 0 0 1];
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
    end
end

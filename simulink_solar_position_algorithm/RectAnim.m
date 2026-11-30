classdef RectAnim < matlab.System
    properties (Access = private)
        fig
        ax
        % Support STL
        hPatchSupport
        V0_support
        F_support
        % Axis 1 STL
        hPatchAxis1
        V0_axis1
        F_axis1
        % Axis 2 STL
        hPatchAxis2
        V0_axis2
        F_axis2
    end
    
    methods (Access = protected)
        function setupImpl(obj)
            % Create figure
            obj.fig = figure('Name', '3D Solar Tracker Animation', 'NumberTitle', 'off');
            obj.ax = axes('Parent', obj.fig);
            hold(obj.ax, 'on');
            grid(obj.ax, 'on');
            axis(obj.ax, 'equal');
            view(obj.ax, [-45 30]);
            xlabel(obj.ax, 'X (East)');
            ylabel(obj.ax, 'Y (North)');
            zlabel(obj.ax, 'Z (Zenith)');
            
            % =========================
            % STL 1: STATIC SUPPORT
            % =========================
            TRs = stlread('Support.stl');
            obj.V0_support = TRs.Points;
            obj.F_support  = TRs.ConnectivityList;
            
            Vsupport = obj.V0_support';
            Vsupport = Vsupport([2 1 3], :);
            Vsupport(1,:) = -Vsupport(1,:);
            scale = 0.01;
            x = 0; y = 0; z = 0;
            Vsupport(1,:) = Vsupport(1,:)*scale + x - 0.1;
            Vsupport(2,:) = Vsupport(2,:)*scale + y;
            Vsupport(3,:) = Vsupport(3,:)*scale + z;
            
            obj.hPatchSupport = patch(obj.ax, ...
                'Faces', obj.F_support, ...
                'Vertices', Vsupport', ...
                'FaceColor', [0.60 0.60 0.60], ...
                'EdgeColor', 'none', ...
                'FaceLighting', 'gouraud', ...
                'AmbientStrength', 0.3, ...
                'DiffuseStrength', 0.8, ...
                'SpecularStrength', 0.9, ...
                'SpecularExponent', 25, ...
                'SpecularColorReflectance', 0.9);
            
            % =========================
            % STL 2: MOBILE AXIS 1
            % =========================
            TR1 = stlread('Axis_1.stl');
            obj.V0_axis1 = TR1.Points;
            obj.F_axis1  = TR1.ConnectivityList;
            
            V1 = obj.V0_axis1';
            angle0_axis1 = deg2rad(0);   
            Rx0_axis1 = [1, 0, 0;
                        0, cos(angle0_axis1), -sin(angle0_axis1);
                        0, sin(angle0_axis1),  cos(angle0_axis1)];
            V1 = Rx0_axis1 * V1;
            q1 = 0;
            px = 0; py = 0; pz = 260;
            V1(1,:) = V1(1,:) - px;
            V1(2,:) = V1(2,:) - py;
            V1(3,:) = V1(3,:) - pz;
            Rx1 = [1, 0, 0;
                   0, cos(q1), -sin(q1);
                   0, sin(q1),  cos(q1)];
            V1 = Rx1 * V1;
            V1(1,:) = V1(1,:) + px;
            V1(2,:) = V1(2,:) + py;
            V1(3,:) = V1(3,:) + pz;
            V1(1,:) = V1(1,:)*scale + x - 0.25;
            V1(2,:) = V1(2,:)*scale + y + 0.1229;
            V1(3,:) = V1(3,:)*scale + z - 2.71;
            
            obj.hPatchAxis1 = patch(obj.ax, ...
                'Faces', obj.F_axis1, ...
                'Vertices', V1', ...
                'FaceColor', [0.64 0.64 0.64], ...
                'EdgeColor', 'none', ...
                'FaceLighting', 'gouraud', ...
                'AmbientStrength', 0.35, ...
                'DiffuseStrength', 0.75, ...
                'SpecularStrength', 1.0, ...
                'SpecularExponent', 30, ...
                'SpecularColorReflectance', 1.0);
            
            % =========================
            % STL 3: MOBILE AXIS 2 (PANEL)
            % =========================
            TR2 = stlread('Axis_2.stl');
            obj.V0_axis2 = TR2.Points;
            obj.F_axis2  = TR2.ConnectivityList;
            
            V2 = obj.V0_axis2';
            q2 = 0;
            angle0 = deg2rad(90);
            Rx0 = [1, 0, 0;
                   0, cos(angle0), -sin(angle0);
                   0, sin(angle0),  cos(angle0)];
            V2 = Rx0 * V2;
            
            px2 = -30; py2 = 10; pz2 = -80;
            V2(1,:) = V2(1,:) - px2;
            V2(2,:) = V2(2,:) - py2;
            V2(3,:) = V2(3,:) - pz2;
            Ry = [cos(q2), 0, sin(q2);
                  0,       1, 0;
                 -sin(q2), 0, cos(q2)];
            V2 = Rx1 * Ry * V2;
            V2(1,:) = V2(1,:) + px2 + 5;
            V2(2,:) = V2(2,:) + py2 - 12;
            V2(3,:) = V2(3,:) + pz2 + 91;
            b  = 0.05*scale;
            l1 = 0.1*scale;
            V2(1,:) = V2(1,:)*scale + x;
            V2(2,:) = V2(2,:)*scale + y;
            V2(3,:) = V2(3,:)*scale + z + b + l1;
            
            obj.hPatchAxis2 = patch(obj.ax, ...
                'Faces', obj.F_axis2, ...
                'Vertices', V2', ...
                'FaceColor', [0.68 0.72 0.76], ...
                'EdgeColor', 'none', ...
                'FaceLighting', 'gouraud', ...
                'AmbientStrength', 0.35, ...
                'DiffuseStrength', 0.75, ...
                'SpecularStrength', 1.0, ...
                'SpecularExponent', 30, ...
                'SpecularColorReflectance', 1.0);
            
            % Lighting setup
            camlight(obj.ax, 'headlight');
            camlight(obj.ax, 'right');
            lighting(obj.ax, 'gouraud');
            material(obj.ax, 'metal');
            xlim(obj.ax, [-5 5]);
            ylim(obj.ax, [-5 5]);
            zlim(obj.ax, [-6 10]);
        end
        
        function stepImpl(obj, Motor_X_Angle, Motor_Y_Angle)
            if isempty(obj.hPatchAxis1) || ~isgraphics(obj.hPatchAxis1)
                return;
            end
            
            scale = 0.01;
            x = 0; y = 0; z = 0;
            b  = 0.05*scale;
            l1 = 0.1*scale;
            
            % Visual calibration for CAD zero adjustment
            offset_stl_x = 0; 
            offset_stl_y = 0; 
            
            % Convert physical motor degrees (90 = center) to real rotation
            rot_x_deg = (Motor_X_Angle - 90) + offset_stl_x;
            rot_y_deg = (Motor_Y_Angle - 90) + offset_stl_y;
            
            q1 = deg2rad(rot_x_deg);
            q2 = deg2rad(rot_y_deg);
            
            % =========================
            % UPDATE AXIS 1
            % =========================
            V1 = obj.V0_axis1';
            angle0_axis1 = deg2rad(0);   
            Rx0_axis1 = [1, 0, 0;
                        0, cos(angle0_axis1), -sin(angle0_axis1);
                        0, sin(angle0_axis1),  cos(angle0_axis1)];
            V1 = Rx0_axis1 * V1;
            px = 0; py = 0; pz = 260;
            V1(1,:) = V1(1,:) - px;
            V1(2,:) = V1(2,:) - py;
            V1(3,:) = V1(3,:) - pz;
            Rx1 = [1, 0, 0;
                   0, cos(q1), -sin(q1);
                   0, sin(q1),  cos(q1)];
            V1 = Rx1 * V1;
            V1(1,:) = V1(1,:) + px;
            V1(2,:) = V1(2,:) + py;
            V1(3,:) = V1(3,:) + pz;
            V1(1,:) = V1(1,:)*scale + x - 0.25;
            V1(2,:) = V1(2,:)*scale + y + 0.1229;
            V1(3,:) = V1(3,:)*scale + z - 2.71;
            
            % =========================
            % UPDATE AXIS 2
            % =========================
            V2 = obj.V0_axis2';
            angle0 = deg2rad(90);
            Rx0 = [1, 0, 0;
                   0, cos(angle0), -sin(angle0);
                   0, sin(angle0),  cos(angle0)];
            V2 = Rx0 * V2;
            px2 = -30; py2 = 10; pz2 = -80;
            V2(1,:) = V2(1,:) - px2;
            V2(2,:) = V2(2,:) - py2;
            V2(3,:) = V2(3,:) - pz2;
            Ry = [cos(q2), 0, sin(q2);
                  0,       1, 0;
                 -sin(q2), 0, cos(q2)];
            
            V2 = Rx1 * Ry * V2;
            V2(1,:) = V2(1,:) + px2 + 5;
            V2(2,:) = V2(2,:) + py2 - 12;
            V2(3,:) = V2(3,:) + pz2 + 91;
            V2(1,:) = V2(1,:)*scale + x;
            V2(2,:) = V2(2,:)*scale + y;
            V2(3,:) = V2(3,:)*scale + z + b + l1;
            
            % =========================
            % UPDATE GRAPHICS
            % =========================
            set(obj.hPatchAxis1, 'Vertices', V1');
            set(obj.hPatchAxis2, 'Vertices', V2');
            drawnow limitrate
        end
        
        function num = getNumInputsImpl(~)
            num = 2;
        end
        
        function [name1, name2] = getInputNamesImpl(~)
            name1 = 'Motor_X_Angle';
            name2 = 'Motor_Y_Angle';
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
end
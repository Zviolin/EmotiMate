import { memo } from 'react';
import { VRMFile } from '../types';
import { User } from 'lucide-react';

interface VRMModelListProps {
  vrmFiles: VRMFile[];
  selectedVRM: string | null;
  onSelect: (file: VRMFile) => void;
}

const PRESET_MODELS = [
  { name: 'Donut-Chan', path: '/models/Donut-Chan.vrm' },
  { name: 'Summer-Chan', path: '/models/Summer-Chan.vrm' },
  { name: 'Test-Chan', path: '/models/Test-Chan.vrm' },
  { name: 'VRoid_V110_Female_v1.1.3', path: '/models/VRoid_V110_Female_v1.1.3.vrm' },
  { name: 'VRoid_V110_Male_v1.1.3', path: '/models/VRoid_V110_Male_v1.1.3.vrm' },
];

function VRMModelListComponent({ vrmFiles, selectedVRM, onSelect }: VRMModelListProps) {
  const allModels = vrmFiles.length > 0 ? vrmFiles : PRESET_MODELS.map(m => ({ name: m.name, path: m.path }));

  return (
    <div className="vrm-model-list-container">
      <style>{`
        .vrm-model-list-container {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .vrm-model-item {
          display: flex;
          align-items: center;
          padding: 12px 16px;
          background: #fafafa;
          border: 1px solid #eee;
          border-radius: 12px;
          cursor: pointer;
          font-size: 14px;
          transition: all 0.2s ease;
          gap: 10px;
        }

        .vrm-model-item:hover {
          background: #f0f0f0;
          transform: translateX(4px);
        }

        .vrm-model-item.active {
          background: linear-gradient(135deg, rgba(230, 126, 34, 0.1) 0%, rgba(243, 156, 18, 0.1) 100%);
          border: 2px solid #e67e22;
          font-weight: 600;
        }

        .vrm-model-item.active .vrm-model-icon {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
        }

        .vrm-model-icon {
          width: 32px;
          height: 32px;
          background: rgba(230, 126, 34, 0.1);
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #e67e22;
          flex-shrink: 0;
        }

        .vrm-model-name {
          flex: 1;
          color: #333;
        }

        @media (max-width: 768px) {
          .vrm-model-item {
            padding: 10px 14px;
            font-size: 13px;
          }

          .vrm-model-icon {
            width: 28px;
            height: 28px;
          }
        }
      `}</style>

      {allModels.length === 0 ? (
        <div style={{ color: '#888', textAlign: 'center', padding: '20px' }}>
          加载中...
        </div>
      ) : (
        allModels.map((file) => (
          <div
            key={file.path}
            className={`vrm-model-item ${selectedVRM === file.path ? 'active' : ''}`}
            onClick={() => onSelect(file)}
          >
            <div className="vrm-model-icon">
              <User size={16} />
            </div>
            <span className="vrm-model-name">{file.name.replace('.vrm', '')}</span>
          </div>
        ))
      )}
    </div>
  );
}

export const ModelList = memo(VRMModelListComponent);

import React, { useState, useRef } from 'react';
import type { DragEvent, ChangeEvent } from 'react';
import { 
  FileUp, 
  File, 
  Trash2, 
  Settings, 
  Download, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle,
  Eye,
  ChevronRight,
  ShieldCheck
} from 'lucide-react';
import { compressPdf } from './compressor';

// Helper to format bytes to human readable format
const formatBytes = (bytes: number, decimals = 2) => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

type CompressionPreset = 'lossless' | 'balanced' | 'max' | 'custom';


export default function App() {
  // File state
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);
  
  // Compression parameters
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [customRatio, setCustomRatio] = useState<number>(50); // percentage of original size (10% - 90%)

  // Processing state
  const [status, setStatus] = useState<'idle' | 'compressing' | 'completed' | 'error'>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [progressMessage, setProgressMessage] = useState<string>('');
  const [progressPhase, setProgressPhase] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Result state
  const [compressedFileUrl, setCompressedFileUrl] = useState<string>('');
  const [compressedSize, setCompressedSize] = useState<number>(0);
  const [percentageSaved, setPercentageSaved] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drag and drop handlers
  const handleDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.type === "application/pdf") {
        setFile(droppedFile);
      } else {
        alert("Vui lòng tải lên file định dạng PDF (.pdf)");
      }
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const removeFile = () => {
    setFile(null);
    setPreset('balanced');
    setCustomRatio(50);
  };

  const triggerFileSelect = () => {
    fileInputRef.current?.click();
  };


  // Calculate estimated size for UI
  const getEstimatedSize = (originalSize: number, selectedPreset: CompressionPreset): string => {
    let multiplier = 0.5;
    if (selectedPreset === 'lossless') multiplier = 0.9;
    else if (selectedPreset === 'balanced') multiplier = 0.5;
    else if (selectedPreset === 'max') multiplier = 0.25;
    else if (selectedPreset === 'custom') multiplier = customRatio / 100;

    return formatBytes(originalSize * multiplier);
  };

  // Run Compression
  const handleCompress = async () => {
    if (!file) return;

    setStatus('compressing');
    setProgress(0);
    setProgressPhase('Khởi tạo');
    setProgressMessage('Đang chuẩn bị dữ liệu và tải bộ nén WebAssembly...');
    setErrorMessage('');

    try {
      // Read file into ArrayBuffer
      const arrayBuffer = await file.arrayBuffer();
      
      const result = await compressPdf(arrayBuffer, {
        preset: preset,
        customRatio: customRatio,
        onProgress: (event) => {
          setProgress(Math.round(event.progress));
          if (event.phase) {
            // Map progress phases to vietnamese for better UI
            const phaseMap: Record<string, string> = {
              'init': 'Đọc tệp tin',
              'optimize': 'Tối ưu cấu trúc',
              'images': 'Nén hình ảnh & nội dung',
              'finalize': 'Đóng gói tệp mới',
              'complete': 'Hoàn tất'
            };
            setProgressPhase(phaseMap[event.phase.toLowerCase()] || event.phase);
          }
          if (event.message) {
            setProgressMessage(event.message);
          }
        }
      });

      // Handle Result
      const blob = new Blob([result.pdf as any], { type: 'application/pdf' });
      const downloadUrl = URL.createObjectURL(blob);

      setCompressedFileUrl(downloadUrl);
      setCompressedSize(result.stats.compressedSize);
      
      // Calculate savings
      const savedBytes = file.size - result.stats.compressedSize;
      const savedPercent = savedBytes > 0 ? (savedBytes / file.size) * 100 : 0;
      setPercentageSaved(savedPercent);

      setStatus('completed');
    } catch (error: any) {
      console.error("Compression Error:", error);
      setStatus('error');
      setErrorMessage(error?.message || 'Có lỗi xảy ra trong quá trình nén file PDF. Vui lòng kiểm tra lại cấu trúc file của bạn.');
    }
  };

  // Download Action
  const triggerDownload = () => {
    if (!compressedFileUrl || !file) return;
    const a = document.createElement('a');
    a.href = compressedFileUrl;
    
    // Append suffix like _compressed to file name
    const originalName = file.name;
    const dotIndex = originalName.lastIndexOf('.');
    const baseName = dotIndex !== -1 ? originalName.substring(0, dotIndex) : originalName;
    const ext = dotIndex !== -1 ? originalName.substring(dotIndex) : '.pdf';
    
    a.download = `${baseName}_compressed${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleReset = () => {
    // Revoke old object URL to prevent memory leaks
    if (compressedFileUrl) {
      URL.revokeObjectURL(compressedFileUrl);
    }
    setCompressedFileUrl('');
    setStatus('idle');
    setProgress(0);
    setProgressPhase('');
    setProgressMessage('');
    removeFile();
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="logo">
          <FileUp size={28} strokeWidth={2.5} />
          <span>Antigravity PDF Compressor</span>
        </div>
        <div className="header-badge">
          <span className="badge-dot"></span>
          <span>Xử lý 100% Offline Bảo Mật</span>
        </div>
      </header>

      {/* Hero Area */}
      {status === 'idle' && (
        <section className="hero-section">
          <h1 className="hero-title">Nén PDF Siêu Tốc & Chất Lượng</h1>
          <p className="hero-subtitle">
            Giảm dung lượng file PDF của bạn trong vài giây ngay trên trình duyệt mà không lo bị lộ dữ liệu.
          </p>
        </section>
      )}

      {/* Main Panel */}
      <main className="glass-panel">
        
        {/* State: Idle (Upload and Configuration) */}
        {status === 'idle' && (
          <div>
            {!file ? (
              /* Dropzone */
              <div 
                className={`dropzone ${dragActive ? 'drag-active' : ''}`}
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={triggerFileSelect}
              >
                <input 
                  ref={fileInputRef}
                  type="file" 
                  className="file-input" 
                  accept=".pdf"
                  onChange={handleFileChange}
                />
                <div className="dropzone-icon-container">
                  <FileUp size={36} />
                </div>
                <div className="dropzone-text">
                  <h3>Kéo thả file PDF vào đây</h3>
                  <p>Hoặc nhấp vào để duyệt file từ máy tính của bạn</p>
                </div>
                <div className="dropzone-limits">
                  Hỗ trợ định dạng .pdf lên tới 100MB
                </div>
              </div>
            ) : (
              /* File Selected & Settings Options */
              <div>
                {/* File Metadata Info Bar */}
                <div className="file-info-bar">
                  <div className="file-meta">
                    <div className="file-icon-box">
                      <File size={22} />
                    </div>
                    <div className="file-details">
                      <h4>{file.name}</h4>
                      <span>Dung lượng gốc: {formatBytes(file.size)}</span>
                    </div>
                  </div>
                  <button className="btn-remove-file" onClick={removeFile} title="Xóa file">
                    <Trash2 size={18} />
                  </button>
                </div>

                {/* Configuration Options Label */}
                <h3 style={{ marginBottom: '1.25rem', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Settings size={18} className="info-icon" />
                  <span>Chọn mức độ nén PDF</span>
                </h3>

                {/* Grid Options Cards */}
                <div className="options-grid">
                  {/* Preset 1: Lossless */}
                  <div 
                    className={`option-card ${preset === 'lossless' ? 'selected' : ''}`}
                    onClick={() => setPreset('lossless')}
                  >
                    <div className="option-header">
                      <span className="option-title">Chất lượng cao</span>
                      <span className="option-badge badge-low">Nén Nhẹ</span>
                    </div>
                    <p className="option-desc">
                      Tối ưu cấu trúc file, dọn dẹp metadata thừa. Giữ nguyên 100% chất lượng hình ảnh.
                    </p>
                    <div className="option-est-size">
                      <span>Dung lượng ước tính:</span>
                      <span>~{getEstimatedSize(file.size, 'lossless')}</span>
                    </div>
                  </div>

                  {/* Preset 2: Balanced */}
                  <div 
                    className={`option-card ${preset === 'balanced' ? 'selected' : ''}`}
                    onClick={() => setPreset('balanced')}
                  >
                    <div className="option-header">
                      <span className="option-title">Cân bằng</span>
                      <span className="option-badge badge-medium">Khuyên dùng</span>
                    </div>
                    <p className="option-desc">
                      Nén hình ảnh xuống 70% chất lượng. Rất thích hợp để lưu trữ hoặc gửi web.
                    </p>
                    <div className="option-est-size">
                      <span>Dung lượng ước tính:</span>
                      <span>~{getEstimatedSize(file.size, 'balanced')}</span>
                    </div>
                  </div>

                  {/* Preset 3: Max */}
                  <div 
                    className={`option-card ${preset === 'max' ? 'selected' : ''}`}
                    onClick={() => setPreset('max')}
                  >
                    <div className="option-header">
                      <span className="option-title">Nén tối đa</span>
                      <span className="option-badge badge-high">Dung lượng nhỏ</span>
                    </div>
                    <p className="option-desc">
                      Giảm chất lượng hình ảnh xuống 50% và giảm DPI. Thích hợp để chia sẻ qua Email/Zalo.
                    </p>
                    <div className="option-est-size">
                      <span>Dung lượng ước tính:</span>
                      <span>~{getEstimatedSize(file.size, 'max')}</span>
                    </div>
                  </div>
                </div>

                {/* Preset 4: Custom Target Slider Toggle */}
                <div 
                  className={`option-card ${preset === 'custom' ? 'selected' : ''}`}
                  onClick={() => setPreset('custom')}
                  style={{ cursor: 'pointer', marginBottom: '1.5rem', width: '100%' }}
                >
                  <div className="option-header">
                    <span className="option-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span>Nén theo dung lượng mục tiêu mong muốn</span>
                    </span>
                    <span className="option-badge badge-medium" style={{ background: 'rgba(168, 85, 247, 0.1)', color: 'var(--color-secondary)', border: '1px solid rgba(168, 85, 247, 0.2)' }}>
                      Tùy chỉnh %
                    </span>
                  </div>
                  <p className="option-desc">
                    Đặt mức dung lượng bạn mong muốn có được sau khi nén. Hệ thống sẽ tự động điều chỉnh thông số thuật toán nén để tiệm cận mục tiêu của bạn.
                  </p>
                </div>

                {/* Custom Target Slider Controls */}
                {preset === 'custom' && (
                  <div className="custom-target-section">
                    <div className="custom-target-header">
                      <span className="custom-target-title">
                        Mục tiêu dung lượng sau nén:
                      </span>
                      <span className="custom-target-value">
                        {formatBytes(file.size * (customRatio / 100))} ({customRatio}%)
                      </span>
                    </div>
                    <div className="slider-container">
                      <input 
                        type="range" 
                        min="10" 
                        max="90" 
                        value={customRatio} 
                        onChange={(e) => setCustomRatio(parseInt(e.target.value))}
                        className="custom-slider"
                      />
                      <div className="slider-labels">
                        <span>Nén mạnh (10%)</span>
                        <span>Cân bằng (50%)</span>
                        <span>Giữ chất lượng (90%)</span>
                      </div>
                    </div>

                    {customRatio < 25 && (
                      <div className="slider-warning">
                        <AlertTriangle size={16} />
                        <span>Mức nén quá cao (&lt; 25%) có thể làm giảm rõ rệt chất lượng hiển thị của hình ảnh và chữ nhỏ.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Submit Action Button */}
                <button className="btn-compress" onClick={handleCompress}>
                  <span>Bắt đầu nén PDF</span>
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* State: Compressing (Progress Indicators) */}
        {status === 'compressing' && (
          <div className="progress-panel">
            <div className="spinner-box">
              <div className="spinner-outer"></div>
              <div className="spinner-inner"></div>
              <div className="progress-number">{progress}%</div>
            </div>
            <h3 className="progress-phase">{progressPhase}...</h3>
            <p className="progress-message">{progressMessage}</p>
          </div>
        )}

        {/* State: Completed (Result Stats & Comparison Chart & PDF Preview) */}
        {status === 'completed' && file && (
          <div className="results-grid">
            
            {/* Left side: comparison data and download action */}
            <div className="results-stats-panel">
              <div className="stats-summary-card">
                <div className="saved-ring-container">
                  <svg className="saved-ring-svg" width="90" height="90">
                    <circle className="ring-bg" cx="45" cy="45" r="40" />
                    <circle 
                      className="ring-fill" 
                      cx="45" 
                      cy="45" 
                      r="40" 
                      strokeDasharray={2 * Math.PI * 40}
                      strokeDashoffset={2 * Math.PI * 40 * (1 - percentageSaved / 100)}
                    />
                    <defs>
                      <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#10b981" />
                        <stop offset="100%" stopColor="#059669" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="ring-text">
                    <span className="ring-percentage">{Math.round(percentageSaved)}%</span>
                    <span className="ring-label">Tiết kiệm</span>
                  </div>
                </div>
                <div className="saved-text-box">
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <CheckCircle2 size={20} color="var(--color-success)" />
                    <span>Nén thành công!</span>
                  </h3>
                  <p>
                    Bạn đã tiết kiệm được <span className="saved-highlight">{formatBytes(file.size - compressedSize)}</span> bộ nhớ lưu trữ.
                  </p>
                </div>
              </div>

              {/* Original File Size Info */}
              <div className="comparison-bar-card">
                <div className="comparison-label">
                  <span>Dung lượng ban đầu</span>
                  <span className="comparison-value">{formatBytes(file.size)}</span>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: '100%', '--color': 'var(--text-muted)' } as React.CSSProperties}></div>
                </div>

                {/* Compressed File Size Info */}
                <div className="comparison-label">
                  <span>Dung lượng sau khi nén</span>
                  <span className="comparison-value" style={{ color: 'var(--color-success)' }}>
                    {formatBytes(compressedSize)}
                  </span>
                </div>
                <div className="bar-track">
                  <div 
                    className="bar-fill" 
                    style={{ 
                      width: `${(compressedSize / file.size) * 100}%`, 
                      '--color': 'var(--color-success)' 
                    } as React.CSSProperties}
                  ></div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="result-actions">
                <button className="btn-download" onClick={triggerDownload}>
                  <Download size={20} />
                  <span>Tải xuống file đã nén</span>
                </button>
                <button className="btn-secondary" onClick={handleReset}>
                  <RefreshCw size={16} />
                  <span>Nén file khác</span>
                </button>
              </div>
            </div>

            {/* Right side: PDF Preview */}
            <div className="preview-panel">
              <div className="preview-header">
                <span className="preview-title">
                  <Eye size={16} style={{ color: 'var(--color-primary)' }} />
                  <span>Xem trước chất lượng file nén</span>
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Trực quan & riêng tư
                </span>
              </div>
              {compressedFileUrl ? (
                <iframe 
                  className="preview-iframe" 
                  src={`${compressedFileUrl}#toolbar=0&navpanes=0`} 
                  title="PDF Compression Quality Preview" 
                />
              ) : (
                <div className="preview-fallback">
                  <AlertTriangle size={24} />
                  <p>Không thể tải trình xem trước PDF.</p>
                </div>
              )}
            </div>

          </div>
        )}

        {/* State: Error (Failsafe fallback display) */}
        {status === 'error' && (
          <div className="progress-panel">
            <div style={{ color: 'var(--color-accent)', marginBottom: '1.5rem' }}>
              <AlertTriangle size={56} />
            </div>
            <h3 className="progress-phase" style={{ color: 'var(--color-accent)' }}>Nén PDF Thất Bại</h3>
            <p className="progress-message" style={{ marginBottom: '2rem' }}>{errorMessage}</p>
            <button className="btn-secondary" onClick={handleReset}>
              <RefreshCw size={16} />
              <span>Quay lại thử lại</span>
            </button>
          </div>
        )}

      </main>

      {/* Info Boxes & Features Grid */}
      {status === 'idle' && (
        <section className="info-footer">
          <ShieldCheck size={24} className="info-icon" style={{ color: 'var(--color-success)' }} />
          <div className="info-text">
            <h4 style={{ color: 'var(--text-primary)' }}>Mọi thứ diễn ra an toàn trên thiết bị của bạn</h4>
            <p>
              Tất cả các thuật toán giải nén, tối ưu hóa và nén hình ảnh PDF được thực hiện bởi mã máy **WebAssembly** chạy trực tiếp trong Sandbox của trình duyệt. File của bạn không bao giờ được gửi lên mạng Internet.
            </p>
          </div>
        </section>
      )}

      {/* Mini Details Footer */}
      <footer style={{ marginTop: 'auto', paddingTop: '3rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        <p>Phát triển với thiết kế cao cấp & tối ưu hóa hiệu suất</p>
      </footer>
    </div>
  );
}

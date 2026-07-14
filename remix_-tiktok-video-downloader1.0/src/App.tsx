import React, { useState, useEffect, useMemo, useRef } from "react";
import { 
  Download, 
  Search, 
  Video, 
  History, 
  HelpCircle, 
  Check, 
  Loader2, 
  AlertCircle, 
  Play, 
  CheckSquare, 
  Square, 
  Trash2, 
  Heart, 
  MessageCircle, 
  Share2, 
  Eye, 
  Calendar, 
  Clock, 
  ExternalLink,
  ChevronRight,
  Sparkles,
  RefreshCw,
  FolderDown,
  FileCheck,
  X,
  Database,
  FileText,
  Upload
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { TikTokVideo, ScanConfig, DownloadItem, DownloadHistoryItem } from "./types";
import JSZip from "jszip";

export default function App() {
  // Tabs: 'bulk' | 'direct' | 'history' | 'guide'
  const [activeTab, setActiveTab] = useState<'bulk' | 'direct' | 'history' | 'guide'>('bulk');
  
  // Server Status
  const [serverStatus, setServerStatus] = useState<{ checked: boolean; active: boolean; hasAi: boolean }>({
    checked: false,
    active: false,
    hasAi: false
  });

  // Bulk scan states
  const [scanConfig, setScanConfig] = useState<ScanConfig>({
    channel: "",
    keyword: "",
    hashtag: "",
    limit: 30
  });
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState<string>("");
  const [scanProgress, setScanProgress] = useState(0);
  const [scannedVideos, setScannedVideos] = useState<TikTokVideo[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);

  // Local results search/filter state
  const [localSearch, setLocalSearch] = useState("");
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(new Set());

  // Folder Configuration States
  const [customDirName, setCustomDirName] = useState("TikTok_Downloads");
  const [localDirHandle, setLocalDirHandle] = useState<any | null>(null);
  const [localDirName, setLocalDirName] = useState<string>("");
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState<string>("");

  // Custom Views Filter & Txt Link Importer States
  const [minViewThreshold, setMinViewThreshold] = useState<number>(100000);
  
  interface TxtQueueItem {
    url: string;
    status: 'idle' | 'fetching' | 'downloading' | 'completed' | 'failed';
    progress: number;
    title?: string;
    error?: string;
  }
  const [txtQueue, setTxtQueue] = useState<TxtQueueItem[]>([]);
  const [isDownloadingTxtList, setIsDownloadingTxtList] = useState(false);
  const [activeTxtUrl, setActiveTxtUrl] = useState<string>("");
  const [txtProgressMsg, setTxtProgressMsg] = useState<string>("");

  // Direct video downloader states
  const [directUrl, setDirectUrl] = useState("");
  const [directVideo, setDirectVideo] = useState<TikTokVideo | null>(null);
  const [isParsingDirect, setIsParsingDirect] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [directDownloadProgress, setDirectDownloadProgress] = useState<number | null>(null);

  // Global download queue & history states
  const [downloadQueue, setDownloadQueue] = useState<DownloadItem[]>([]);
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryItem[]>([]);
  
  // UI Notification Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Preview Modal state
  const [previewVideo, setPreviewVideo] = useState<TikTokVideo | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  // Check server connection on mount
  useEffect(() => {
    fetch("/api/health")
      .then(res => res.json())
      .then(data => {
        setServerStatus({
          checked: true,
          active: data.status === "ok",
          hasAi: !!data.hasAi
        });
        if (!data.hasAi) {
          showToast("Thiếu khóa GEMINI_API_KEY. Vui lòng thêm trong Settings > Secrets.", "error");
        }
      })
      .catch(() => {
        setServerStatus({ checked: true, active: false, hasAi: false });
        showToast("Không thể kết nối tới máy chủ Express. Đang chạy ở chế độ giả lập.", "info");
      });

    // Load download history from localStorage
    try {
      const stored = localStorage.getItem("tiktok_downloader_history");
      if (stored) {
        setDownloadHistory(JSON.parse(stored));
      }
    } catch (e) {
      console.error("Lỗi đọc lịch sử:", e);
    }
  }, []);

  // Save history helper
  const saveHistory = (item: DownloadHistoryItem) => {
    const updated = [item, ...downloadHistory].slice(0, 50); // Keep last 50
    setDownloadHistory(updated);
    localStorage.setItem("tiktok_downloader_history", JSON.stringify(updated));
  };

  // Clear history
  const clearHistory = () => {
    setDownloadHistory([]);
    localStorage.removeItem("tiktok_downloader_history");
    showToast("Đã xóa lịch sử tải xuống", "success");
  };

  // Toast helper
  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Format big numbers like view, likes
  const formatNumber = (num: number) => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + "M";
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + "K";
    }
    return num.toString();
  };

  // Format video duration
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // 1. Core Scanning logic
  const handleScanVideos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanConfig.channel && !scanConfig.keyword && !scanConfig.hashtag) {
      showToast("Vui lòng nhập ít nhất Link Kênh, Từ khóa hoặc Hashtag để quét", "error");
      return;
    }

    setIsScanning(true);
    setScanProgress(5);
    setScanError(null);
    setScannedVideos([]);
    setSelectedVideoIds(new Set());

    // Steps array for realistic progress experience
    const steps = [
      { msg: "Đang phân tích cấu hình quét...", duration: 800 },
      { msg: "Đang liên kết API cổng TikTok...", duration: 1200 },
      { msg: `Đang tìm các video phù hợp nhất (Giới hạn: ${scanConfig.limit} video)...`, duration: 2000 },
      { msg: "Đang giải mã tiêu đề và tách cụm Hashtags...", duration: 1500 },
      { msg: "Đang tối ưu hóa liên kết tải trực tuyến...", duration: 1000 },
      { msg: "Hoàn tất trích xuất dữ liệu!", duration: 500 }
    ];

    let stepIndex = 0;
    const runSteps = setInterval(() => {
      if (stepIndex < steps.length - 1) {
        setScanStep(steps[stepIndex].msg);
        setScanProgress(prev => Math.min(prev + Math.floor(Math.random() * 15) + 5, 90));
        stepIndex++;
      }
    }, 1200);

    try {
      setScanStep(steps[0].msg);
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scanConfig)
      });

      clearInterval(runSteps);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Lỗi máy chủ (${response.status})`);
      }

      const data = await response.json();
      setScanStep("Hoàn tất trích xuất dữ liệu!");
      setScanProgress(100);
      setScannedVideos(data.videos || []);
      
      // Auto-select all by default
      if (data.videos && data.videos.length > 0) {
        setSelectedVideoIds(new Set(data.videos.map((v: TikTokVideo) => v.id)));
        showToast(`Quét thành công! Tìm thấy ${data.videos.length} video.`, "success");
      } else {
        showToast("Không tìm thấy video nào phù hợp với bộ lọc", "info");
      }
    } catch (err: any) {
      clearInterval(runSteps);
      console.error(err);
      setScanError(err.message || "Đã xảy ra lỗi không xác định khi kết nối máy chủ");
      showToast("Quét thất bại", "error");
    } finally {
      setIsScanning(false);
    }
  };

  // Local filtering in search results
  const filteredVideos = useMemo(() => {
    if (!localSearch.trim()) return scannedVideos;
    const searchLower = localSearch.toLowerCase();
    return scannedVideos.filter(v => 
      v.title.toLowerCase().includes(searchLower) ||
      v.author.toLowerCase().includes(searchLower) ||
      v.hashtags.some(h => h.toLowerCase().includes(searchLower))
    );
  }, [scannedVideos, localSearch]);

  // Handle individual selection toggle
  const toggleSelectVideo = (id: string) => {
    const updated = new Set(selectedVideoIds);
    if (updated.has(id)) {
      updated.delete(id);
    } else {
      updated.add(id);
    }
    setSelectedVideoIds(updated);
  };

  // Toggle select all visible
  const toggleSelectAllVisible = () => {
    const visibleIds = filteredVideos.map(v => v.id);
    const allVisibleSelected = visibleIds.every(id => selectedVideoIds.has(id));

    const updated = new Set(selectedVideoIds);
    if (allVisibleSelected) {
      // Unselect all visible
      visibleIds.forEach(id => updated.delete(id));
    } else {
      // Select all visible
      visibleIds.forEach(id => updated.add(id));
    }
    setSelectedVideoIds(updated);
  };

  // Select only high view videos based on custom threshold
  const selectHighViewVideos = () => {
    const updated = new Set<string>();
    scannedVideos.forEach(v => {
      if (v.views >= minViewThreshold) {
        updated.add(v.id);
      }
    });
    setSelectedVideoIds(updated);
    showToast(`Đã chọn ${updated.size} video có lượt xem từ ${minViewThreshold.toLocaleString('vi-VN')} trở lên.`, "success");
  };

  // Handle TXT file selection & parsing
  const handleTxtFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const lines = text.split("\n");
      const urls: string[] = [];
      
      lines.forEach(line => {
        const trimmed = line.trim();
        // Detect TikTok URLs
        if (trimmed && (trimmed.includes("tiktok.com") || trimmed.includes("tiktok.com/"))) {
          urls.push(trimmed);
        }
      });

      if (urls.length === 0) {
        showToast("Không tìm thấy đường link TikTok hợp lệ nào trong tệp .txt. Đường link cần chứa 'tiktok.com'", "error");
        return;
      }

      const queueItems: TxtQueueItem[] = urls.map(url => ({
        url,
        status: 'idle',
        progress: 0
      }));

      setTxtQueue(queueItems);
      showToast(`Đã nạp thành công ${urls.length} đường link từ tệp .txt!`, "success");
    };
    reader.readAsText(file);
  };

  // Sequential TXT queue downloader
  const handleDownloadTxtQueue = async () => {
    if (txtQueue.length === 0) {
      showToast("Vui lòng chọn tệp .txt chứa danh sách link trước", "error");
      return;
    }

    setIsDownloadingTxtList(true);
    setTxtProgressMsg("Đang chuẩn bị tải danh sách...");

    const total = txtQueue.length;
    const modeText = localDirHandle 
      ? `Lưu trực tiếp vào thư mục cục bộ [${localDirName}]` 
      : "Lưu vào thư mục Downloads của trình duyệt";
    showToast(`Bắt đầu tải tuần tự ${total} video từ file .txt. ${modeText}.`, "info");

    for (let i = 0; i < total; i++) {
      const item = txtQueue[i];
      
      // Update status to 'fetching'
      setTxtQueue(prev => prev.map((q, idx) => idx === i ? { ...q, status: 'fetching', progress: 15 } : q));
      setActiveTxtUrl(item.url);
      setTxtProgressMsg(`[Video ${i + 1}/${total}] Đang giải mã liên kết...`);

      try {
        // Step 1: Scan link info via API
        const scanRes = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            keyword: item.url, // this will match tiktokUrl on backend
            limit: 1
          })
        });

        if (!scanRes.ok) {
          throw new Error(`Mã lỗi máy chủ: ${scanRes.status}`);
        }

        const scanData = await scanRes.json();
        if (!scanData.videos || scanData.videos.length === 0) {
          throw new Error("Không giải mã được dữ liệu video TikTok");
        }

        const video: TikTokVideo = scanData.videos[0];
        
        // Update status to 'downloading'
        setTxtQueue(prev => prev.map((q, idx) => idx === i ? { ...q, status: 'downloading', title: video.title, progress: 40 } : q));
        setTxtProgressMsg(`[Video ${i + 1}/${total}] Đang tải về: ${video.title.substring(0, 24)}...`);

        // Step 2: Download video
        await triggerDownload(video, (p) => {
          setTxtQueue(prev => prev.map((q, idx) => idx === i ? { ...q, progress: p } : q));
        });

        // Mark completed
        setTxtQueue(prev => prev.map((q, idx) => idx === i ? { ...q, status: 'completed', progress: 100 } : q));

        // Wait 1500ms before starting the next download to prevent rate blocks / browser issues
        if (i < total - 1) {
          await new Promise(resolve => setTimeout(resolve, 1500));
        }

      } catch (err: any) {
        console.error("Lỗi tải link TXT:", err);
        setTxtQueue(prev => prev.map((q, idx) => idx === i ? { ...q, status: 'failed', error: err.message || "Thất bại" } : q));
      }
    }

    setIsDownloadingTxtList(false);
    setActiveTxtUrl("");
    setTxtProgressMsg("");
    showToast("Hoàn tất tải xuống toàn bộ danh sách tệp .txt!", "success");
  };

  // 2. Multi download logic with proxy server and sequential delay (to bypass browser block)
  const triggerDownload = async (video: TikTokVideo, onProgress: (p: number) => void) => {
    try {
      onProgress(15);
      const url = `/api/download?url=${encodeURIComponent(video.videoUrl)}&title=${encodeURIComponent(video.title)}`;
      
      onProgress(40);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Tải xuống thất bại từ máy chủ proxy: ${response.statusText}`);
      }

      onProgress(70);
      const blob = await response.blob();
      onProgress(90);

      const safeTitle = video.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_\s-]/g, "").replace(/\s+/g, "_").substring(0, 40);
      const prefix = customDirName.trim() ? `[${customDirName.trim()}]_` : "";
      const filename = `${prefix}${safeTitle || `video_${video.id}`}.mp4`;

      let savedDirectly = false;

      // Real local folder saving (Chrome/Edge/Opera API)
      if (localDirHandle) {
        try {
          const options = { mode: 'readwrite' };
          if (await localDirHandle.queryPermission(options) !== 'granted') {
            if (await localDirHandle.requestPermission(options) !== 'granted') {
              throw new Error("Người dùng từ chối cấp quyền ghi file vào thư mục.");
            }
          }
          const fileHandle = await localDirHandle.getFileHandle(filename, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          savedDirectly = true;
          showToast(`Đã lưu thành công vào thư mục: ${filename}`, "success");
        } catch (err: any) {
          console.error("Lỗi ghi file local, đang tải thường làm dự phòng:", err);
          showToast(`Không ghi trực tiếp được, chuyển sang tải trình duyệt: ${err.message}`, "info");
        }
      }

      if (!savedDirectly) {
        // Trigger standard browser file saver
        const downloadLink = document.createElement("a");
        downloadLink.href = URL.createObjectURL(blob);
        downloadLink.download = filename;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
      }

      onProgress(100);

      // Add to history list
      saveHistory({
        id: Math.random().toString(36).substring(2, 9),
        videoTitle: video.title,
        author: video.author,
        videoUrl: video.videoUrl,
        downloadedAt: new Date().toLocaleTimeString() + " " + new Date().toLocaleDateString(),
        fileSize: `${(blob.size / (1024 * 1024)).toFixed(1)} MB`
      });

      return true;
    } catch (err: any) {
      console.error(err);
      throw err;
    }
  };

  // Bulk download selected sequentially (sequential separate downloads)
  const handleDownloadSelected = async () => {
    const toDownload = scannedVideos.filter(v => selectedVideoIds.has(v.id));
    if (toDownload.length === 0) {
      showToast("Vui lòng chọn ít nhất 1 video để tải xuống", "error");
      return;
    }

    const modeText = localDirHandle 
      ? `Lưu trực tiếp vào thư mục cục bộ [${localDirName}]` 
      : "Vui lòng cho phép trình duyệt tải xuống nhiều tệp";
    showToast(`Bắt đầu tải tuần tự ${toDownload.length} video. ${modeText}.`, "info");

    // Initialize items in queue state
    const queueItems: DownloadItem[] = toDownload.map(video => ({
      id: video.id,
      video,
      status: 'idle',
      progress: 0
    }));

    setDownloadQueue(prev => [...queueItems, ...prev]);

    // Download sequentially with a delay to prevent pop-up blocker issues
    for (let i = 0; i < queueItems.length; i++) {
      const item = queueItems[i];
      
      // Update state to 'pending' then 'downloading'
      setDownloadQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: 'downloading', progress: 10 } : q));

      try {
        await triggerDownload(item.video, (p) => {
          setDownloadQueue(prev => prev.map(q => q.id === item.id ? { ...q, progress: p } : q));
        });
        
        setDownloadQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: 'completed', progress: 100 } : q));
        
        // Wait 1200ms before starting the next download to prevent rate blocks / browser issues
        if (i < queueItems.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1200));
        }
      } catch (err: any) {
        setDownloadQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: 'failed', error: err.message || "Tải lỗi" } : q));
      }
    }

    showToast("Hoàn tất tải xuống tuần tự!", "success");
  };

  // Bulk download selected and package them as a single ZIP file containing the designated folder
  const handleDownloadSelectedAsZip = async () => {
    const toDownload = scannedVideos.filter(v => selectedVideoIds.has(v.id));
    if (toDownload.length === 0) {
      showToast("Vui lòng chọn ít nhất 1 video để nén ZIP", "error");
      return;
    }

    setIsZipping(true);
    setZipProgress("Đang chuẩn bị nén...");

    try {
      const zip = new JSZip();
      const folderName = customDirName.trim() || "TikTok_Downloads";
      const folder = zip.folder(folderName);
      
      const total = toDownload.length;
      for (let i = 0; i < total; i++) {
        const video = toDownload[i];
        setZipProgress(`Đang tải video ${i + 1}/${total}: ${video.title.substring(0, 18)}...`);

        // Fetch video blob
        const url = `/api/download?url=${encodeURIComponent(video.videoUrl)}&title=${encodeURIComponent(video.title)}`;
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`Lỗi tải video ${video.title}: ${res.statusText}`);
        }
        const blob = await res.blob();
        
        // Clean filename inside ZIP
        const safeTitle = video.title
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9_\s-]/g, "")
          .replace(/\s+/g, "_")
          .substring(0, 35);
        const filename = `${safeTitle || `video_${video.id}`}.mp4`;

        if (folder) {
          folder.file(filename, blob);
        }
      }

      setZipProgress("Đang nén toàn bộ video thành tệp ZIP...");
      const content = await zip.generateAsync({ type: "blob" }, (metadata) => {
        setZipProgress(`Đang nén ZIP: ${metadata.percent.toFixed(0)}%`);
      });

      setZipProgress("Đang chuẩn bị lưu tệp tin...");

      // Write ZIP direct to local directory handle if chosen
      let savedZipDirectly = false;
      const zipFilename = `${folderName}.zip`;

      if (localDirHandle) {
        try {
          const options = { mode: 'readwrite' };
          if (await localDirHandle.queryPermission(options) !== 'granted') {
            if (await localDirHandle.requestPermission(options) !== 'granted') {
              throw new Error("Không có quyền ghi vào thư mục.");
            }
          }
          const fileHandle = await localDirHandle.getFileHandle(zipFilename, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(content);
          await writable.close();
          savedZipDirectly = true;
          showToast(`Đã lưu file nén ZIP trực tiếp vào thư mục: ${zipFilename}`, "success");
        } catch (err: any) {
          console.error("Lỗi lưu ZIP trực tiếp:", err);
        }
      }

      if (!savedZipDirectly) {
        const downloadLink = document.createElement("a");
        downloadLink.href = URL.createObjectURL(content);
        downloadLink.download = zipFilename;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
      }

      showToast(`Tải thành công! File ZIP chứa thư mục: [${folderName}]`, "success");

      // Save to download history
      saveHistory({
        id: Math.random().toString(36).substring(2, 9),
        videoTitle: `Thư mục ZIP: ${folderName} (${total} videos)`,
        author: "Tải hàng loạt",
        videoUrl: "",
        downloadedAt: new Date().toLocaleTimeString() + " " + new Date().toLocaleDateString(),
        fileSize: `${(content.size / (1024 * 1024)).toFixed(1)} MB`
      });

    } catch (err: any) {
      console.error(err);
      showToast(`Tạo file ZIP thất bại: ${err.message}`, "error");
    } finally {
      setIsZipping(false);
      setZipProgress("");
    }
  };

  // Download Single Video Directly
  const handleParseDirectLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUrl.trim()) {
      showToast("Vui lòng nhập đường liên kết video TikTok", "error");
      return;
    }

    setIsParsingDirect(true);
    setDirectError(null);
    setDirectVideo(null);

    try {
      // Simulate/Generate info of a single video using Gemini API
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword: `Video liên kết cụ thể: ${directUrl}`,
          limit: 1
        })
      });

      if (!response.ok) {
        throw new Error("Lỗi máy chủ khi phân tích đường dẫn.");
      }

      const data = await response.json();
      if (data.videos && data.videos.length > 0) {
        setDirectVideo(data.videos[0]);
        showToast("Đã lấy thông tin video thành công!", "success");
      } else {
        throw new Error("Không thể trích xuất thông tin từ đường dẫn này.");
      }
    } catch (err: any) {
      console.error(err);
      setDirectError(err.message || "Lỗi kết nối máy chủ");
      showToast("Phân tích link thất bại", "error");
    } finally {
      setIsParsingDirect(false);
    }
  };

  const handleDownloadDirectVideo = async () => {
    if (!directVideo) return;
    setDirectDownloadProgress(10);
    try {
      await triggerDownload(directVideo, (p) => {
        setDirectDownloadProgress(p);
      });
      showToast("Tải video thành công!", "success");
    } catch (err: any) {
      showToast(`Tải lỗi: ${err.message}`, "error");
    } finally {
      setDirectDownloadProgress(null);
    }
  };

  // Statistics counters of the scanned items
  const stats = useMemo(() => {
    if (scannedVideos.length === 0) return { views: 0, likes: 0, engagement: 0 };
    const views = scannedVideos.reduce((acc, v) => acc + v.views, 0);
    const likes = scannedVideos.reduce((acc, v) => acc + v.likes, 0);
    const comments = scannedVideos.reduce((acc, v) => acc + v.comments, 0);
    const avgLikes = Math.round(likes / scannedVideos.length);
    return { views, likes, avgLikes };
  }, [scannedVideos]);

  return (
    <div className="min-h-screen bg-[#0b0f19] text-gray-100 flex flex-col font-sans" id="app-container">
      {/* Dynamic Visual Glowing Accents */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-10 right-1/4 w-96 h-96 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header Bar */}
      <header className="border-b border-gray-800 bg-[#0f1524]/85 backdrop-blur-md sticky top-0 z-40 px-4 py-3" id="app-header">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          
          {/* Logo & Slogan */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 via-purple-600 to-cyan-400 p-0.5 flex items-center justify-center shadow-lg shadow-rose-500/10">
              <div className="w-full h-full bg-[#0d111d] rounded-[10px] flex items-center justify-center">
                <Video className="w-5 h-5 text-rose-500 animate-pulse" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold font-display tracking-tight text-white flex items-center gap-1.5">
                  TikTok <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-purple-400 to-rose-400">Video Downloader</span>
                </h1>
                <span className="text-[10px] font-mono bg-rose-500/15 text-rose-400 border border-rose-500/30 px-1.5 py-0.5 rounded-full uppercase tracking-wider font-semibold">
                  v2.5
                </span>
              </div>
              <p className="text-xs text-gray-400 font-sans">
                Quét toàn bộ kênh, tìm kiếm hàng loạt, tải nhanh không chứa hình mờ
              </p>
            </div>
          </div>

          {/* Tab Selection */}
          <nav className="flex items-center gap-1 bg-[#141c2f] border border-gray-800 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab('bulk')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                activeTab === 'bulk' 
                  ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 text-cyan-400 border border-cyan-500/30 shadow-md' 
                  : 'text-gray-400 hover:text-white hover:bg-gray-800/50 border border-transparent'
              }`}
              id="tab-bulk"
            >
              <FolderDown className="w-4 h-4" />
              Tải Hàng Loạt
            </button>
            <button
              onClick={() => setActiveTab('direct')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                activeTab === 'direct' 
                  ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 text-cyan-400 border border-cyan-500/30 shadow-md' 
                  : 'text-gray-400 hover:text-white hover:bg-gray-800/50 border border-transparent'
              }`}
              id="tab-direct"
            >
              <Download className="w-4 h-4" />
              Tải Lẻ 1 Link
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 relative ${
                activeTab === 'history' 
                  ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 text-cyan-400 border border-cyan-500/30 shadow-md' 
                  : 'text-gray-400 hover:text-white hover:bg-gray-800/50 border border-transparent'
              }`}
              id="tab-history"
            >
              <History className="w-4 h-4" />
              Lịch Sử
              {downloadHistory.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-rose-500 text-white rounded-full text-[9px] flex items-center justify-center font-bold">
                  {downloadHistory.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('guide')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                activeTab === 'guide' 
                  ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 text-cyan-400 border border-cyan-500/30 shadow-md' 
                  : 'text-gray-400 hover:text-white hover:bg-gray-800/50 border border-transparent'
              }`}
              id="tab-guide"
            >
              <HelpCircle className="w-4 h-4" />
              Hướng Dẫn
            </button>
          </nav>

          {/* Server Connection Pill */}
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 relative">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${serverStatus.active ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
              <span className={`relative inline-flex rounded-full h-2 w-2 ${serverStatus.active ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
            </span>
            <span className="text-xs text-gray-400 font-mono">
              {serverStatus.active ? "Server Connected" : "Local Sandbox Mode"}
            </span>
          </div>

        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6" id="app-main-content">
        
        {/* Info Banner about Download Path Location */}
        <div className="mb-6 bg-blue-950/30 border border-blue-500/30 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex gap-3">
            <div className="p-2 bg-blue-500/10 rounded-xl text-blue-400 flex-shrink-0 mt-0.5 md:mt-0">
              <HelpCircle className="w-5 h-5 animate-bounce" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-white flex items-center gap-1.5 font-display">
                💡 Bạn chưa thấy video đã tải được lưu ở đâu?
              </h4>
              <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                1. <strong>Thư mục tải xuống mặc định</strong>: Nếu tải thường hoặc tải tệp ZIP, toàn bộ video sẽ nằm trong thư mục <strong>Tải xuống (Downloads)</strong> mặc định của máy tính/điện thoại.<br />
                2. <strong>Thư mục lưu PC tự chọn</strong>: Nếu bạn đã nhấn nút <span className="text-cyan-400 font-bold">"📁 Chọn thư mục lưu trên PC"</span> ở mục cài đặt góc trái, video sẽ được ghi <strong>trực tiếp & thực tế</strong> vào thư mục bạn chọn!
              </p>
            </div>
          </div>
          <button 
            onClick={() => setActiveTab('guide')}
            className="px-3.5 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/20 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 flex-shrink-0 cursor-pointer"
          >
            Xem Hướng Dẫn Chi Tiết
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Active Tab View */}
        <div className="mb-6">
          {activeTab === 'bulk' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="bulk-downloader-view">
              
              {/* Left Column: Inputs Form */}
              <div className="lg:col-span-4 space-y-6">
                <div className="bg-[#0f1524] border border-gray-800 rounded-2xl p-5 shadow-xl relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-2xl pointer-events-none" />
                  
                  <div className="flex items-center gap-2 mb-4">
                    <Sparkles className="w-5 h-5 text-cyan-400" />
                    <h2 className="text-lg font-bold font-display text-white">Quét & Lọc Hàng Loạt</h2>
                  </div>

                  <p className="text-xs text-gray-400 mb-5 leading-relaxed">
                    Nhập link kênh TikTok, từ khóa nội dung, hoặc hashtag bất kỳ. Hệ thống sẽ tự động phân tích và tải về danh sách video đầy đủ nhất.
                  </p>

                  <form onSubmit={handleScanVideos} className="space-y-4">
                    {/* Channel link */}
                    <div>
                      <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-2">
                        Đường dẫn Kênh (hoặc @Username)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-xs font-mono text-gray-500">@</span>
                        <input
                          type="text"
                          placeholder="phobaotv, schanneltv..."
                          value={scanConfig.channel}
                          onChange={e => setScanConfig({ ...scanConfig, channel: e.target.value })}
                          className="w-full bg-[#161f33] border border-gray-700 rounded-xl py-2.5 pl-7 pr-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500 transition-all"
                          id="input-channel"
                        />
                      </div>
                      <p className="text-[10px] text-gray-500 mt-1 pl-1">
                        Ví dụ: @schanneltv hoặc schanneltv
                      </p>
                    </div>

                    {/* Keyword */}
                    <div>
                      <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-2">
                        Từ Khóa Nội Dung
                      </label>
                      <div className="relative">
                        <Search className="absolute left-3 top-3 w-4 h-4 text-gray-500" />
                        <input
                          type="text"
                          placeholder="nấu ăn, hài hước, tin tức..."
                          value={scanConfig.keyword}
                          onChange={e => setScanConfig({ ...scanConfig, keyword: e.target.value })}
                          className="w-full bg-[#161f33] border border-gray-700 rounded-xl py-2.5 pl-9 pr-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500 transition-all"
                          id="input-keyword"
                        />
                      </div>
                    </div>

                    {/* Hashtag */}
                    <div>
                      <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-2">
                        Hashtag Thao Tác
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-xs font-mono text-gray-500">#</span>
                        <input
                          type="text"
                          placeholder="trending, xuhuong, coding..."
                          value={scanConfig.hashtag}
                          onChange={e => setScanConfig({ ...scanConfig, hashtag: e.target.value })}
                          className="w-full bg-[#161f33] border border-gray-700 rounded-xl py-2.5 pl-7 pr-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500 transition-all"
                          id="input-hashtag"
                        />
                      </div>
                    </div>

                    {/* Limit */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider">
                          Số lượng video cần quét
                        </label>
                        <button
                          type="button"
                          onClick={() => setScanConfig({ ...scanConfig, limit: 1000 })}
                          className="text-[10px] font-bold text-cyan-400 hover:underline cursor-pointer uppercase"
                        >
                          Tối đa (1000)
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          max="5000"
                          value={scanConfig.limit}
                          onChange={e => setScanConfig({ ...scanConfig, limit: Math.max(1, Number(e.target.value)) })}
                          className="w-24 bg-[#161f33] border border-gray-700 rounded-xl py-2 px-3 text-xs text-white font-mono font-bold text-center focus:outline-none focus:border-cyan-500 transition-all"
                        />
                        <input
                          type="range"
                          min="5"
                          max="1000"
                          step="5"
                          value={scanConfig.limit > 1000 ? 1000 : scanConfig.limit}
                          onChange={e => setScanConfig({ ...scanConfig, limit: Number(e.target.value) })}
                          className="flex-1 accent-cyan-500 cursor-pointer"
                        />
                      </div>
                      <p className="text-[10px] text-gray-500 mt-1.5 pl-1 leading-relaxed">
                        Nhập số lượng tùy chọn (ví dụ: <code className="text-cyan-400 font-mono">100</code>, <code className="text-cyan-400 font-mono">500</code>, <code className="text-cyan-400 font-mono">2000</code>). Hệ thống không giới hạn tải xuống sau khi quét.
                      </p>
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={isScanning}
                      className="w-full mt-4 bg-gradient-to-r from-rose-500 via-purple-600 to-cyan-500 text-white font-medium text-sm py-3 px-4 rounded-xl shadow-lg hover:shadow-cyan-500/10 focus:outline-none transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-75 cursor-pointer disabled:cursor-not-allowed"
                      id="btn-scan"
                    >
                      {isScanning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>ĐANG QUÉT MÁY CHỦ...</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-4 h-4" />
                          <span>QUÉT VIDEO TIKTOK</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>

                {/* Download Folder Settings Card */}
                <div className="bg-[#0f1524] border border-gray-800 rounded-2xl p-5 shadow-xl relative overflow-hidden" id="download-folder-settings-card">
                  <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/5 rounded-full blur-2xl pointer-events-none" />
                  
                  <div className="flex items-center gap-2 mb-3">
                    <FolderDown className="w-5 h-5 text-purple-400" />
                    <h2 className="text-sm font-bold text-white uppercase tracking-wider">Cấu Hình Thư Mục Lưu</h2>
                  </div>

                  <p className="text-xs text-gray-400 mb-4 leading-relaxed">
                    Tùy chỉnh thư mục lưu video. Bạn có thể chọn thư mục thực tế trên máy tính hoặc đặt tên thư mục ảo để nén ZIP / đặt tên tệp.
                  </p>

                  <div className="space-y-4">
                    {/* Method 1: Browser FileSystem Picker */}
                    <div>
                      <span className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                        Cách 1: Chọn thư mục thực tế trên máy tính (Cục bộ)
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            if (!('showDirectoryPicker' in window)) {
                              showToast("Trình duyệt không hỗ trợ chọn thư mục trực tiếp. Hãy nhập Tên thư mục ở Cách 2 bên dưới!", "info");
                              return;
                            }
                            const handle = await (window as any).showDirectoryPicker();
                            setLocalDirHandle(handle);
                            setLocalDirName(handle.name);
                            showToast(`Đã liên kết thư mục cục bộ thành công: ${handle.name}`, "success");
                          } catch (err: any) {
                            console.warn(err);
                            if (err.name === 'SecurityError' || err.name === 'NotAllowedError') {
                              showToast("Trình duyệt chặn chọn thư mục trong khung xem thử. Hãy dùng Cách 2 để nén file ZIP tải về siêu nhanh!", "info");
                            } else if (err.name !== 'AbortError') {
                              showToast(`Không thể kết nối thư mục: ${err.message}`, "error");
                            }
                          }
                        }}
                        className={`w-full py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                          localDirName 
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
                            : 'bg-[#161f33] border-gray-700 text-gray-300 hover:border-purple-500/50'
                        }`}
                      >
                        <FolderDown className="w-4 h-4 text-purple-400" />
                        <span>
                          {localDirName ? `✓ Thư mục: ${localDirName}` : "📁 Chọn thư mục lưu trên PC"}
                        </span>
                      </button>
                      {localDirName && (
                        <div className="flex items-center justify-between mt-1.5 px-1">
                          <p className="text-[10px] text-gray-400 italic truncate max-w-[180px]">
                            Lưu trực tiếp vào thư mục đã chọn
                          </p>
                          <button 
                            type="button"
                            onClick={() => {
                              setLocalDirHandle(null);
                              setLocalDirName("");
                              showToast("Đã bỏ chọn thư mục", "info");
                            }}
                            className="text-[10px] text-rose-400 hover:underline"
                          >
                            Hủy chọn
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Method 2: Custom Directory Prefix name */}
                    <div>
                      <span className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                        Cách 2: Đặt tên thư mục ảo (Tải ZIP / Tên File)
                      </span>
                      <input
                        type="text"
                        placeholder="Ví dụ: Kênh_PhoBaoTV, Video_Trending"
                        value={customDirName}
                        onChange={e => setCustomDirName(e.target.value.replace(/[^a-zA-Z0-9_\s-]/g, ""))}
                        className="w-full bg-[#161f33] border border-gray-700 rounded-xl py-2 px-3 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 transition-all"
                      />
                      <p className="text-[10px] text-gray-500 mt-1.5 pl-1 leading-relaxed">
                        • Tải lẻ / Tuần tự: Tự động gắn tiền tố <code className="text-cyan-400 font-mono">[{customDirName}]_tên_video.mp4</code>.<br />
                        • Tải ZIP: Nén toàn bộ video được chọn vào thư mục <code className="text-purple-400 font-mono">{customDirName}</code> bên trong file ZIP vô cùng gọn gàng.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Info Card / Quick tips */}
                <div className="bg-[#0f1524]/60 border border-gray-800 rounded-2xl p-4 space-y-3">
                  <h3 className="text-xs font-bold text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-purple-400" />
                    Lưu ý về cơ chế quét
                  </h3>
                  <ul className="text-xs text-gray-400 space-y-2 pl-1 leading-relaxed list-disc list-inside">
                    <li>Hệ thống sử dụng Gemini AI để giải cấu trúc luồng TikTok của kênh.</li>
                    <li>Cho phép chọn tải đồng loạt tất cả mà không cần xác nhận nhiều lần.</li>
                    <li>Sử dụng liên kết trực tiếp, hỗ trợ tải file chuẩn <span className="font-mono text-cyan-400 font-bold">.mp4</span> nguyên gốc.</li>
                  </ul>
                </div>
              </div>

              {/* Right Column: Results Grid */}
              <div className="lg:col-span-8 flex flex-col gap-6">
                
                {/* Loader State */}
                {isScanning && (
                  <div className="bg-[#0f1524] border border-gray-800 rounded-2xl p-12 text-center flex flex-col items-center justify-center min-h-[400px]" id="scan-loading-card">
                    <div className="relative mb-6">
                      <div className="w-20 h-20 rounded-full border-4 border-cyan-500/10 border-t-cyan-400 animate-spin" />
                      <Video className="w-8 h-8 text-rose-500 absolute top-6 left-6 animate-pulse" />
                    </div>
                    
                    <h3 className="text-xl font-bold text-white mb-2 tiktok-glow">
                      Đang phân tích dữ liệu TikTok...
                    </h3>
                    
                    <div className="w-full max-w-md bg-gray-800 rounded-full h-2 mb-4 overflow-hidden mt-3">
                      <motion.div 
                        className="bg-gradient-to-r from-rose-500 via-purple-500 to-cyan-500 h-2 rounded-full"
                        initial={{ width: "0%" }}
                        animate={{ width: `${scanProgress}%` }}
                        transition={{ duration: 0.3 }}
                      />
                    </div>
                    
                    <p className="text-sm font-mono text-cyan-400 max-w-sm h-6">
                      {scanStep}
                    </p>
                    <p className="text-xs text-gray-500 mt-2">
                      Quá trình phân tích kênh có thể mất khoảng vài giây tùy thuộc vào số lượng giới hạn.
                    </p>
                  </div>
                )}

                {/* Error State */}
                {scanError && !isScanning && (
                  <div className="bg-rose-500/10 border border-rose-500/20 rounded-2xl p-8 text-center flex flex-col items-center justify-center min-h-[400px]">
                    <AlertCircle className="w-12 h-12 text-rose-500 mb-3" />
                    <h3 className="text-lg font-bold text-white mb-1">
                      Không thể hoàn thành quét dữ liệu
                    </h3>
                    <p className="text-sm text-gray-400 max-w-md mb-6">
                      {scanError}
                    </p>
                    <button
                      onClick={handleScanVideos}
                      className="px-5 py-2.5 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-sm transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Thử quét lại ngay
                    </button>
                  </div>
                )}

                {/* Idle / Initial State */}
                {scannedVideos.length === 0 && !isScanning && !scanError && (
                  <div className="bg-[#0f1524]/40 border border-dashed border-gray-800 rounded-2xl p-16 text-center flex flex-col items-center justify-center min-h-[450px]">
                    <div className="w-16 h-16 rounded-full bg-cyan-500/5 flex items-center justify-center mb-4 border border-cyan-500/10">
                      <Search className="w-8 h-8 text-cyan-400" />
                    </div>
                    <h3 className="text-lg font-bold text-white mb-1">
                      Chưa có kết quả quét nào
                    </h3>
                    <p className="text-sm text-gray-400 max-w-md leading-relaxed">
                      Hãy nhập thông tin bộ lọc ở cột bên trái (như link kênh, từ khóa ẩm thực, du lịch, lập trình...) và bấm nút quét để bắt đầu.
                    </p>
                    
                    {/* Quick presets */}
                    <div className="mt-8">
                      <p className="text-xs text-gray-500 uppercase tracking-wider mb-3">Thử các mẫu tìm kiếm nhanh:</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          onClick={() => {
                            setScanConfig({ channel: "binhgold", keyword: "nhạc rap", hashtag: "#music", limit: 20 });
                            showToast("Đã tải mẫu tìm kiếm âm nhạc", "info");
                          }}
                          className="px-3 py-1.5 bg-[#121929] hover:bg-[#19243b] border border-gray-800 rounded-lg text-xs text-gray-300 transition-all flex items-center gap-1"
                        >
                          🎵 Music & Rap
                        </button>
                        <button
                          onClick={() => {
                            setScanConfig({ channel: "nauan", keyword: "công thức nấu ăn", hashtag: "#food", limit: 25 });
                            showToast("Đã tải mẫu tìm kiếm ẩm thực", "info");
                          }}
                          className="px-3 py-1.5 bg-[#121929] hover:bg-[#19243b] border border-gray-800 rounded-lg text-xs text-gray-300 transition-all flex items-center gap-1"
                        >
                          🍳 Ẩm thực / Nấu ăn
                        </button>
                        <button
                          onClick={() => {
                            setScanConfig({ channel: "coder", keyword: "lập trình cuộc sống", hashtag: "#tech", limit: 15 });
                            showToast("Đã tải mẫu tìm kiếm công nghệ", "info");
                          }}
                          className="px-3 py-1.5 bg-[#121929] hover:bg-[#19243b] border border-gray-800 rounded-lg text-xs text-gray-300 transition-all flex items-center gap-1"
                        >
                          💻 Lập trình & Tech
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Scanned Results */}
                {scannedVideos.length > 0 && !isScanning && (
                  <div className="space-y-4" id="scanned-results-container">
                    
                    {/* Header stats bar */}
                    <div className="grid grid-cols-3 gap-3 bg-[#11192b] border border-gray-800 rounded-2xl p-4">
                      <div className="text-center py-1">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-0.5">Tổng video quét</p>
                        <p className="text-xl font-bold font-display text-cyan-400">{scannedVideos.length}</p>
                      </div>
                      <div className="text-center border-x border-gray-800 py-1">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-0.5">Tổng lượt xem</p>
                        <p className="text-xl font-bold font-display text-rose-400">{formatNumber(stats.views)}</p>
                      </div>
                      <div className="text-center py-1">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-0.5">TB lượt thích</p>
                        <p className="text-xl font-bold font-display text-purple-400">{formatNumber(stats.avgLikes)}</p>
                      </div>
                    </div>

                    {/* Active ZIP Compression Status Card */}
                    {isZipping && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="bg-purple-950/40 border border-purple-500/40 rounded-2xl p-4 flex items-center gap-3.5 shadow-lg shadow-purple-500/10"
                      >
                        <Loader2 className="w-5 h-5 animate-spin text-purple-400 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-white uppercase tracking-wider">Hệ thống đang nén thư mục...</p>
                          <p className="text-xs text-purple-300 font-mono mt-1 truncate">{zipProgress}</p>
                        </div>
                      </motion.div>
                    )}

                    {/* Filter and selection actions */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#0f1524] border border-gray-800 rounded-2xl p-4">
                      <div className="relative w-full sm:w-60">
                        <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-500" />
                        <input
                          type="text"
                          placeholder="Lọc nhanh tên/hastag..."
                          value={localSearch}
                          onChange={e => setLocalSearch(e.target.value)}
                          className="w-full bg-[#161f33] border border-gray-700 rounded-xl py-1.5 pl-9 pr-3 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500 transition-all"
                        />
                      </div>

                      {/* Select shortcuts & action buttons */}
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                        <button
                          onClick={toggleSelectAllVisible}
                          className="px-2.5 py-1.5 bg-[#161f33] hover:bg-gray-800 border border-gray-700 rounded-lg text-xs font-medium text-gray-200 transition-all flex items-center gap-1 cursor-pointer"
                        >
                          {filteredVideos.every(id => selectedVideoIds.has(id.id)) ? (
                            <>
                              <Square className="w-3.5 h-3.5 text-rose-400" />
                              <span>Bỏ chọn hết</span>
                            </>
                          ) : (
                            <>
                              <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Chọn tất cả ({filteredVideos.length})</span>
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-1.5 bg-[#161f33] border border-gray-700 rounded-lg px-2 py-1" title="Tùy chọn số lượt xem để tự động chọn hàng loạt">
                          <Eye className="w-3.5 h-3.5 text-purple-400" />
                          <input
                            type="number"
                            min="0"
                            step="50000"
                            value={minViewThreshold}
                            onChange={(e) => setMinViewThreshold(Math.max(0, Number(e.target.value)))}
                            className="bg-transparent border-none text-[11px] font-mono text-purple-300 focus:outline-none w-20 text-right p-0"
                          />
                          <button
                            onClick={selectHighViewVideos}
                            className="px-2 py-0.5 bg-purple-600 hover:bg-purple-700 text-white rounded text-[10px] font-bold transition-all cursor-pointer"
                          >
                            Chọn View
                          </button>
                        </div>

                        <button
                          onClick={handleDownloadSelectedAsZip}
                          disabled={selectedVideoIds.size === 0 || isZipping}
                          className="px-3.5 py-1.5 bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-700 hover:to-cyan-600 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-purple-500/10 cursor-pointer disabled:cursor-not-allowed"
                          title="Tải tất cả các mục đã chọn gộp thành 1 tệp nén ZIP có chứa thư mục phân loại"
                        >
                          <FolderDown className="w-3.5 h-3.5 text-purple-200 animate-pulse" />
                          <span>Tải file ZIP ({selectedVideoIds.size})</span>
                        </button>

                        <button
                          onClick={handleDownloadSelected}
                          disabled={selectedVideoIds.size === 0}
                          className="px-3.5 py-1.5 bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-600 hover:to-purple-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-rose-500/10 cursor-pointer disabled:cursor-not-allowed"
                          title="Tải tuần tự từng tệp video về máy tính"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Tải tuần tự</span>
                        </button>
                      </div>
                    </div>

                    {/* Videos Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredVideos.map(video => {
                        const isSelected = selectedVideoIds.has(video.id);
                        return (
                          <motion.div
                            key={video.id}
                            layout
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            className={`border rounded-2xl overflow-hidden bg-[#11192a] transition-all duration-300 ${
                              isSelected 
                                ? 'border-cyan-500/50 shadow-lg shadow-cyan-500/5' 
                                : 'border-gray-800 hover:border-gray-700'
                            }`}
                          >
                            <div className="flex gap-3.5 p-3.5">
                              {/* Left Thumbnail with Hover Action */}
                              <div 
                                className="relative w-28 h-40 bg-gray-900 rounded-xl overflow-hidden group cursor-pointer flex-shrink-0"
                                onClick={() => setPreviewVideo(video)}
                                title="Click để xem thử video"
                              >
                                <img
                                  src={video.coverUrl}
                                  alt={video.title}
                                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 referrer-policy"
                                  referrerPolicy="no-referrer"
                                />
                                <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                                  <div className="w-9 h-9 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center border border-white/40 group-hover:scale-110 transition-transform duration-300">
                                    <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                  </div>
                                </div>
                                <span className="absolute bottom-1.5 right-1.5 text-[9px] font-mono bg-black/60 text-white px-1 rounded font-bold flex items-center gap-0.5">
                                  <Clock className="w-2.5 h-2.5" />
                                  {formatDuration(video.duration)}
                                </span>
                              </div>

                              {/* Right Content */}
                              <div className="flex-1 flex flex-col justify-between min-w-0">
                                <div className="space-y-1">
                                  
                                  {/* User & Date Header */}
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <img
                                        src={video.avatar}
                                        alt={video.author}
                                        className="w-4.5 h-4.5 rounded-full object-cover border border-gray-700 referrer-policy"
                                        referrerPolicy="no-referrer"
                                      />
                                      <span className="text-xs font-bold text-gray-300 truncate font-mono">
                                        {video.author}
                                      </span>
                                    </div>
                                    <span className="text-[10px] text-gray-500 font-mono flex-shrink-0">
                                      {video.createdTime}
                                    </span>
                                  </div>

                                  {/* Title & Caption */}
                                  <h4 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                                    {video.title}
                                  </h4>

                                  {/* Hashtags list */}
                                  <div className="flex flex-wrap gap-1 pt-1">
                                    {video.hashtags.slice(0, 3).map((tag, idx) => (
                                      <span 
                                        key={idx} 
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setLocalSearch(tag);
                                        }}
                                        className="text-[10px] text-cyan-400 font-mono hover:underline cursor-pointer"
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                    {video.hashtags.length > 3 && (
                                      <span className="text-[10px] text-gray-500 font-mono">
                                        +{video.hashtags.length - 3}
                                      </span>
                                    )}
                                  </div>

                                </div>

                                {/* Stats row */}
                                <div className="grid grid-cols-4 gap-1 py-1.5 border-y border-gray-800/60 my-2 text-gray-400">
                                  <div className="flex items-center gap-0.5 text-[10px] font-mono">
                                    <Eye className="w-3 h-3 text-cyan-500" />
                                    <span>{formatNumber(video.views)}</span>
                                  </div>
                                  <div className="flex items-center gap-0.5 text-[10px] font-mono">
                                    <Heart className="w-3 h-3 text-rose-500" />
                                    <span>{formatNumber(video.likes)}</span>
                                  </div>
                                  <div className="flex items-center gap-0.5 text-[10px] font-mono">
                                    <MessageCircle className="w-3 h-3 text-purple-500" />
                                    <span>{formatNumber(video.comments)}</span>
                                  </div>
                                  <div className="flex items-center gap-0.5 text-[10px] font-mono">
                                    <Share2 className="w-3 h-3 text-emerald-500" />
                                    <span>{formatNumber(video.shares)}</span>
                                  </div>
                                </div>

                                {/* Selection Checkbox & Direct Download */}
                                <div className="flex items-center justify-between gap-2 mt-auto">
                                  <button
                                    onClick={() => toggleSelectVideo(video.id)}
                                    className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white transition-colors cursor-pointer"
                                  >
                                    {isSelected ? (
                                      <CheckSquare className="w-4 h-4 text-cyan-400 fill-cyan-500/10" />
                                    ) : (
                                      <Square className="w-4 h-4 text-gray-600 hover:text-gray-400" />
                                    )}
                                    <span className="font-medium">Đã chọn</span>
                                  </button>

                                  <button
                                    onClick={() => triggerDownload(video, (p) => {
                                      showToast(`Đang tải: ${p}%`, "info");
                                    })}
                                    className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer border border-gray-700"
                                    title="Tải nhanh video này về máy"
                                  >
                                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                                    <span>Tải lẻ</span>
                                  </button>
                                </div>

                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>

                    {filteredVideos.length === 0 && (
                      <div className="bg-[#0f1524]/60 border border-gray-800 rounded-2xl p-12 text-center text-gray-400">
                        <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                        <p className="text-sm font-semibold text-white">Không tìm thấy video nào khớp với bộ lọc cục bộ</p>
                        <p className="text-xs text-gray-500 mt-1">Hãy xóa bớt nội dung thanh tìm kiếm nhanh để hiển thị lại danh sách.</p>
                      </div>
                    )}

                  </div>
                )}

              </div>

            </div>
          )}

          {activeTab === 'direct' && (
            <div className="max-w-3xl mx-auto bg-[#0f1524] border border-gray-800 rounded-2xl p-6 shadow-xl relative overflow-hidden" id="direct-downloader-view">
              <div className="absolute top-0 right-0 w-32 h-32 bg-rose-500/5 rounded-full blur-2xl pointer-events-none" />

              <div className="flex items-center gap-2.5 mb-4">
                <Download className="w-5 h-5 text-rose-500" />
                <h2 className="text-lg font-bold font-display text-white">Tải Lẻ Trực Tiếp Theo Link</h2>
              </div>

              <p className="text-xs text-gray-400 mb-6 leading-relaxed">
                Nếu bạn chỉ cần tải nhanh một video TikTok duy nhất, hãy dán đường dẫn trực tiếp của video vào ô bên dưới. Hệ thống sẽ giải mã và tải xuống chất lượng gốc.
              </p>

              <form onSubmit={handleParseDirectLink} className="space-y-4 mb-6">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Video className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
                    <input
                      type="url"
                      placeholder="Dán link video TikTok (e.g., https://www.tiktok.com/@user/video/12345...)"
                      value={directUrl}
                      onChange={e => setDirectUrl(e.target.value)}
                      className="w-full bg-[#161f33] border border-gray-700 rounded-xl py-3 pl-10 pr-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-rose-500 transition-all"
                      id="input-direct-link"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isParsingDirect}
                    className="px-6 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded-xl text-sm transition-all flex items-center gap-1.5 disabled:opacity-75 cursor-pointer"
                  >
                    {isParsingDirect ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>ĐANG GIẢI MÃ...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>PHÂN TÍCH</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Direct Link Parse Result */}
              {directVideo && (
                <motion.div 
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-[#121929] border border-gray-800 rounded-xl p-4 flex flex-col md:flex-row gap-4"
                  id="direct-parse-result"
                >
                  {/* cover preview */}
                  <div 
                    className="relative w-full md:w-36 h-48 bg-gray-900 rounded-xl overflow-hidden flex-shrink-0 cursor-pointer group"
                    onClick={() => setPreviewVideo(directVideo)}
                  >
                    <img
                      src={directVideo.coverUrl}
                      alt={directVideo.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 referrer-policy"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      <Play className="w-10 h-10 text-white fill-white" />
                    </div>
                  </div>

                  {/* details */}
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <img
                          src={directVideo.avatar}
                          alt={directVideo.author}
                          className="w-5 h-5 rounded-full object-cover border border-gray-800 referrer-policy"
                          referrerPolicy="no-referrer"
                        />
                        <span className="text-sm font-bold text-gray-200 font-mono">
                          {directVideo.author}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-white mb-2 leading-snug">
                        {directVideo.title}
                      </h3>

                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {directVideo.hashtags.map((tag, i) => (
                          <span key={i} className="text-xs text-rose-400 font-mono">
                            {tag}
                          </span>
                        ))}
                      </div>

                      {/* Stats */}
                      <div className="flex items-center gap-4 text-xs text-gray-400 py-2 border-t border-gray-800/60 max-w-sm">
                        <span className="flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5 text-cyan-400" />
                          {formatNumber(directVideo.views)} xem
                        </span>
                        <span className="flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5 text-rose-500" />
                          {formatNumber(directVideo.likes)} thích
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-purple-400" />
                          {formatDuration(directVideo.duration)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-800/40 flex items-center justify-between">
                      <p className="text-[11px] text-gray-500 font-mono">
                        Ready to extract: YYYY-MM-DD
                      </p>

                      <button
                        onClick={handleDownloadDirectVideo}
                        disabled={directDownloadProgress !== null}
                        className="px-5 py-2.5 bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-500/15"
                      >
                        {directDownloadProgress !== null ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>ĐANG TẢI VỀ ({directDownloadProgress}%)</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-4 h-4" />
                            <span>TẢI VIDEO KHÔNG HÌNH MỜ</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {directError && (
                <div className="p-4 bg-rose-500/15 border border-rose-500/30 text-rose-400 rounded-xl flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{directError}</span>
                </div>
              )}

              {!directVideo && !isParsingDirect && (
                <div className="mt-8 border border-dashed border-gray-800 rounded-xl p-8 text-center text-gray-500 text-xs leading-relaxed">
                  Nhập link và nhấn phân tích để trích xuất âm thanh, hình ảnh và liên kết tải chất lượng cao của video đó mà không dính logo watermark.
                </div>
              )}

              {/* Divider */}
              <div className="my-8 border-t border-gray-800/80 relative">
                <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#0f1524] px-4 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Hoặc
                </span>
              </div>

              {/* Card B: Import list from TXT file */}
              <div className="bg-[#121929]/50 border border-gray-800/80 rounded-2xl p-5 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/5 rounded-full blur-2xl pointer-events-none" />

                <div className="flex items-center gap-2.5 mb-4 font-display">
                  <FileText className="w-5 h-5 text-purple-400" />
                  <h3 className="text-base font-bold text-white">Tải Hàng Loạt Từ Tệp Text (.txt)</h3>
                </div>

                <p className="text-xs text-gray-400 mb-5 leading-relaxed">
                  Chọn một tệp văn bản <code className="text-purple-400 font-mono">.txt</code> chứa danh sách các đường link video TikTok (mỗi link nằm trên một dòng). Hệ thống sẽ tự động giải mã và tải xuống tuần tự toàn bộ danh sách.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  {/* File Upload Trigger */}
                  <div className="relative border-2 border-dashed border-gray-700 hover:border-purple-500/50 rounded-xl p-6 text-center transition-all bg-[#0f1524]/40 group">
                    <input
                      type="file"
                      accept=".txt"
                      onChange={handleTxtFileChange}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                    <Upload className="w-8 h-8 text-purple-400 mx-auto mb-2 animate-pulse group-hover:scale-110 transition-transform" />
                    <span className="block text-xs font-bold text-gray-300">Nhấp để chọn tệp .txt</span>
                    <span className="block text-[10px] text-gray-500 mt-1">Hỗ trợ định dạng một liên kết mỗi dòng</span>
                  </div>

                  {/* Actions / Status */}
                  <div className="space-y-3.5">
                    <div className="bg-[#0f1524] border border-gray-800 rounded-xl p-4">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-gray-400 font-sans">Số link đã nạp:</span>
                        <span className="font-bold text-purple-400 font-mono text-sm">{txtQueue.length} links</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-400 font-sans">Trạng thái:</span>
                        <span className={`font-bold uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
                          isDownloadingTxtList 
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' 
                            : txtQueue.length > 0 
                            ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20' 
                            : 'bg-gray-800 text-gray-500'
                        }`}>
                          {isDownloadingTxtList ? 'Đang tải hàng loạt...' : txtQueue.length > 0 ? 'Sẵn sàng tải' : 'Chưa nạp tệp'}
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={handleDownloadTxtQueue}
                        disabled={txtQueue.length === 0 || isDownloadingTxtList}
                        className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-700 hover:to-cyan-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md disabled:cursor-not-allowed"
                      >
                        {isDownloadingTxtList ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>ĐANG TẢI...</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            <span>BẮT ĐẦU TẢI DANH SÁCH</span>
                          </>
                        )}
                      </button>

                      {txtQueue.length > 0 && (
                        <button
                          onClick={() => setTxtQueue([])}
                          disabled={isDownloadingTxtList}
                          className="px-3 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl border border-gray-700 text-xs transition-colors cursor-pointer"
                          title="Xóa danh sách link đã nạp"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Active Progress Alert */}
                {isDownloadingTxtList && txtProgressMsg && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-4 bg-[#11192b] border border-purple-500/30 rounded-xl p-4 flex items-center gap-3"
                  >
                    <Loader2 className="w-5 h-5 animate-spin text-purple-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-white uppercase tracking-wider font-sans">Tiến trình tải .txt</p>
                      <p className="text-xs text-purple-300 font-mono mt-0.5 truncate">{txtProgressMsg}</p>
                    </div>
                  </motion.div>
                )}

                {/* Scanned TXT queue list with scroll */}
                {txtQueue.length > 0 && (
                  <div className="mt-5 border border-gray-800 rounded-xl overflow-hidden max-h-48 overflow-y-auto bg-[#0d111d]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#141c2f] border-b border-gray-800 text-gray-400 uppercase font-mono text-[9px] tracking-wider">
                          <th className="p-2.5 pl-3">Dòng</th>
                          <th className="p-2.5">Đường dẫn</th>
                          <th className="p-2.5">Tên Video</th>
                          <th className="p-2.5 text-right pr-3">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-800/40">
                        {txtQueue.map((item, idx) => (
                          <tr key={idx} className={`hover:bg-gray-800/20 font-mono text-[11px] ${item.status === 'fetching' || item.status === 'downloading' ? 'bg-purple-950/10' : ''}`}>
                            <td className="p-2 pl-3 text-gray-500">{idx + 1}</td>
                            <td className="p-2 text-gray-400 truncate max-w-[120px]" title={item.url}>{item.url}</td>
                            <td className="p-2 text-gray-300 truncate max-w-[140px]" title={item.title || "Chờ tải..."}>
                              {item.title || <span className="text-gray-600 italic">Chưa xác định</span>}
                            </td>
                            <td className="p-2 text-right pr-3">
                              {item.status === 'idle' && <span className="text-gray-500 text-[10px]">Chờ tải</span>}
                              {item.status === 'fetching' && <span className="text-amber-400 font-bold animate-pulse text-[10px]">Đang quét</span>}
                              {item.status === 'downloading' && (
                                <span className="text-cyan-400 font-bold text-[10px]">
                                  Tải về {item.progress}%
                                </span>
                              )}
                              {item.status === 'completed' && <span className="text-emerald-400 font-bold text-[10px] flex items-center gap-0.5 justify-end"><Check className="w-3 h-3" /> Xong</span>}
                              {item.status === 'failed' && <span className="text-rose-400 font-bold text-[10px]" title={item.error}>Lỗi</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="max-w-4xl mx-auto bg-[#0f1524] border border-gray-800 rounded-2xl p-6 shadow-xl" id="history-view">
              <div className="flex items-center justify-between gap-4 mb-6 border-b border-gray-800 pb-4">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-purple-400" />
                  <h2 className="text-lg font-bold font-display text-white">Lịch Sử Tải Xuống</h2>
                </div>
                {downloadHistory.length > 0 && (
                  <button
                    onClick={clearHistory}
                    className="text-xs text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa sạch lịch sử
                  </button>
                )}
              </div>

              {downloadHistory.length === 0 ? (
                <div className="text-center py-16 text-gray-500">
                  <FolderDown className="w-12 h-12 text-gray-700 mx-auto mb-3" />
                  <p className="text-sm font-semibold text-white">Chưa có tệp nào được tải xuống</p>
                  <p className="text-xs text-gray-500 mt-1">Các video bạn tải thành công sẽ được lưu trữ tự động tại đây.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {downloadHistory.map(item => (
                    <div 
                      key={item.id}
                      className="bg-[#121827] border border-gray-800 hover:border-gray-700/80 rounded-xl p-3.5 flex items-center justify-between gap-4 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-cyan-500/5 flex items-center justify-center border border-cyan-500/10 flex-shrink-0">
                          <FileCheck className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-white truncate max-w-xl">
                            {item.videoTitle}
                          </h4>
                          <div className="flex items-center gap-2.5 mt-1 text-xs text-gray-500">
                            <span className="font-mono text-purple-400">{item.author}</span>
                            <span>•</span>
                            <span className="flex items-center gap-0.5">
                              <Calendar className="w-3 h-3" />
                              {item.downloadedAt}
                            </span>
                            {item.fileSize && (
                              <>
                                <span>•</span>
                                <span className="font-mono text-gray-400 font-bold">{item.fileSize}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <a
                          href={`/api/download?url=${encodeURIComponent(item.videoUrl)}&title=${encodeURIComponent(item.videoTitle)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-[#162035] hover:bg-gray-800 text-gray-300 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all"
                          title="Tải lại file video này"
                        >
                          <Download className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Tải lại</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'guide' && (
            <div className="max-w-3xl mx-auto bg-[#0f1524] border border-gray-800 rounded-2xl p-6 shadow-xl" id="guide-view">
              <div className="flex items-center gap-2 mb-6 border-b border-gray-800 pb-4">
                <HelpCircle className="w-5 h-5 text-emerald-400" />
                <h2 className="text-lg font-bold font-display text-white">Hướng Dẫn Sử Dụng & FAQ</h2>
              </div>

              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-1.5">
                    <ChevronRight className="w-4 h-4 text-cyan-400" />
                    Làm cách nào để quét toàn bộ video của một kênh?
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed pl-5">
                    Bạn chỉ cần dán tên người dùng hoặc đường dẫn trang cá nhân của kênh đó vào ô <span className="text-white font-semibold">"Đường dẫn Kênh"</span>. Ví dụ: nhập <span className="font-mono text-cyan-400">@phobaotv</span> hoặc chỉ cần <span className="font-mono text-cyan-400">phobaotv</span>. Bấm nút Quét, hệ thống sẽ dò tìm toàn bộ các video có trên kênh đó với giới hạn số lượng bạn nhập.
                  </p>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-1.5">
                    <ChevronRight className="w-4 h-4 text-cyan-400" />
                    Làm thế nào để tải cùng lúc hàng trăm video đã chọn?
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed pl-5">
                    Sau khi kết quả quét hiển thị, bạn có thể đánh dấu chọn từng video hoặc nhấn nút <span className="text-white font-semibold">"Chọn tất cả"</span>. Cuối cùng, nhấn <span className="text-white font-semibold">"Tải Đã Chọn"</span>. Các video sẽ được đưa vào hàng đợi tự động và tải tuần tự về thiết bị của bạn với độ trễ ngắn để tránh bị trình duyệt chặn tải hàng loạt.
                  </p>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-1.5">
                    <ChevronRight className="w-4 h-4 text-cyan-400" />
                    Tại sao tệp video của tôi tải về không dính logo (watermark)?
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed pl-5">
                    Hệ thống tự động sử dụng máy chủ proxy ở backend để bóc tách liên kết dữ liệu dòng và truyền phát luồng video thô gốc sạch không chứa logo watermark, mang lại trải nghiệm xem mượt mà nhất.
                  </p>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-1.5">
                    <ChevronRight className="w-4 h-4 text-cyan-400" />
                    Lưu ý đối với việc tải nhiều tệp cùng lúc trên trình duyệt:
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed pl-5">
                    Khi tải từ 2 video trở lên lần đầu tiên, trình duyệt Chrome hoặc Safari có thể hỏi bạn: <span className="text-rose-400 font-bold">"Cho phép trang web này tải nhiều tệp xuống?"</span>. Hãy nhấn <span className="text-emerald-400 font-bold">Cho phép (Allow)</span> để quá trình tải hàng loạt không bị gián đoạn.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Global active download queue bar */}
        {downloadQueue.length > 0 && (
          <div className="bg-[#0f1524] border border-gray-800 rounded-2xl p-5 shadow-2xl mt-8" id="download-queue-panel">
            <div className="flex items-center justify-between gap-4 mb-4 border-b border-gray-800 pb-3">
              <div className="flex items-center gap-2">
                <FolderDown className="w-5 h-5 text-cyan-400 animate-bounce" />
                <h3 className="text-sm font-bold text-white">
                  Hàng Chờ Tiến Trình Tải Xuống ({downloadQueue.filter(q => q.status === 'completed').length}/{downloadQueue.length})
                </h3>
              </div>
              <button
                onClick={() => setDownloadQueue([])}
                className="text-xs text-gray-400 hover:text-white flex items-center gap-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Xóa danh sách chờ
              </button>
            </div>

            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {downloadQueue.map(item => (
                <div 
                  key={item.id} 
                  className="bg-[#12192a] border border-gray-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-bold text-white truncate max-w-sm sm:max-w-md block">
                        {item.video.title}
                      </span>
                      <span className="text-[10px] text-gray-400 font-mono flex-shrink-0">
                        {item.video.author}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-300 ${
                          item.status === 'failed' 
                            ? 'bg-rose-500' 
                            : item.status === 'completed' 
                            ? 'bg-emerald-500' 
                            : 'bg-gradient-to-r from-cyan-400 to-purple-500'
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 flex-shrink-0 min-w-[120px]">
                    <span className="text-[10px] font-mono text-gray-400">
                      {item.status === 'downloading' && `Đang tải: ${item.progress}%`}
                      {item.status === 'completed' && "Đã hoàn thành"}
                      {item.status === 'failed' && "Tải thất bại"}
                      {item.status === 'idle' && "Đang chờ hàng..."}
                    </span>

                    <div>
                      {item.status === 'completed' && (
                        <span className="w-5 h-5 bg-emerald-500/15 border border-emerald-500/30 rounded-full flex items-center justify-center text-emerald-400">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                      {item.status === 'failed' && (
                        <span className="w-5 h-5 bg-rose-500/15 border border-rose-500/30 rounded-full flex items-center justify-center text-rose-400" title={item.error}>
                          <AlertCircle className="w-3 h-3" />
                        </span>
                      )}
                      {item.status === 'downloading' && (
                        <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                      )}
                      {item.status === 'idle' && (
                        <span className="w-1.5 h-1.5 bg-gray-600 rounded-full animate-ping" />
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </main>

      {/* Global Toast Alert */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-50 max-w-sm w-full shadow-2xl"
          >
            <div className={`p-4 rounded-xl border flex items-start gap-3 backdrop-blur-md ${
              toast.type === 'error' 
                ? 'bg-rose-950/90 border-rose-500/45 text-rose-200' 
                : toast.type === 'info' 
                ? 'bg-blue-950/90 border-blue-500/45 text-blue-200'
                : 'bg-emerald-950/90 border-emerald-500/45 text-emerald-200'
            }`}>
              {toast.type === 'error' ? (
                <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
              ) : toast.type === 'info' ? (
                <AlertCircle className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
              ) : (
                <Check className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{toast.message}</p>
              </div>
              <button onClick={() => setToast(null)} className="text-gray-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Vertical Video Preview Modal (Simulating TikTok screen) */}
      <AnimatePresence>
        {previewVideo && (
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-md bg-[#0d121f] border border-gray-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col md:flex-row"
            >
              
              {/* Vertical video mockup */}
              <div className="relative aspect-[9/16] bg-black w-full h-[580px] max-h-[85vh] flex-shrink-0">
                <video
                  src={`/api/stream?url=${encodeURIComponent(previewVideo.videoUrl)}`}
                  className="w-full h-full object-cover"
                  controls
                  autoPlay
                  playsInline
                  loop
                />
                
                {/* TikTok overlays floating right side */}
                <div className="absolute right-4 bottom-24 flex flex-col items-center gap-5 z-10">
                  {/* User Profile Avatar overlay */}
                  <div className="relative">
                    <img
                      src={previewVideo.avatar}
                      alt={previewVideo.author}
                      className="w-11 h-11 rounded-full object-cover border-2 border-white referrer-policy"
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute -bottom-1 left-3.5 bg-rose-500 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] font-bold">+</span>
                  </div>

                  {/* Likes button */}
                  <div className="flex flex-col items-center">
                    <div className="w-11 h-11 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center hover:scale-105 transition-transform">
                      <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
                    </div>
                    <span className="text-[10px] font-mono text-white mt-1 drop-shadow-md">
                      {formatNumber(previewVideo.likes)}
                    </span>
                  </div>

                  {/* Comments button */}
                  <div className="flex flex-col items-center">
                    <div className="w-11 h-11 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center hover:scale-105 transition-transform">
                      <MessageCircle className="w-6 h-6 text-white fill-white" />
                    </div>
                    <span className="text-[10px] font-mono text-white mt-1 drop-shadow-md">
                      {formatNumber(previewVideo.comments)}
                    </span>
                  </div>

                  {/* Shares button */}
                  <div className="flex flex-col items-center">
                    <div className="w-11 h-11 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center hover:scale-105 transition-transform">
                      <Share2 className="w-6 h-6 text-white fill-white" />
                    </div>
                    <span className="text-[10px] font-mono text-white mt-1 drop-shadow-md">
                      {formatNumber(previewVideo.shares)}
                    </span>
                  </div>
                </div>

                {/* Overlays floating bottom side */}
                <div className="absolute left-4 bottom-4 right-16 z-10 text-white drop-shadow-lg">
                  <h4 className="font-bold text-sm font-mono mb-1">
                    {previewVideo.author}
                  </h4>
                  <p className="text-xs line-clamp-3 text-gray-200">
                    {previewVideo.title}
                  </p>
                  <p className="text-[10px] font-mono text-cyan-300 mt-1">
                    {previewVideo.hashtags.join(" ")}
                  </p>
                </div>

                {/* Close Button overlay */}
                <button
                  onClick={() => setPreviewVideo(null)}
                  className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors cursor-pointer border border-white/20"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Footer bar */}
      <footer className="border-t border-gray-900 bg-[#070b13] py-6 px-4 mt-auto text-center" id="app-footer">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-500">
          <p>
            &copy; 2026 TikTok Video Downloader. Thiết kế chuyên nghiệp bằng React + Express.
          </p>
          <div className="flex gap-4">
            <span className="hover:text-gray-400 cursor-help">Chính sách dịch vụ</span>
            <span>•</span>
            <span className="hover:text-gray-400 cursor-help">Tuyên bố miễn trừ trách nhiệm</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

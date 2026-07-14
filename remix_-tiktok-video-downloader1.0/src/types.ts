export interface TikTokVideo {
  id: string;
  title: string;
  caption: string;
  hashtags: string[];
  author: string;
  avatar: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  duration: number; // in seconds
  coverUrl: string;
  videoUrl: string;
  createdTime: string;
}

export interface ScanConfig {
  channel: string;
  keyword: string;
  hashtag: string;
  limit: number;
}

export interface DownloadItem {
  id: string;
  video: TikTokVideo;
  status: 'idle' | 'pending' | 'downloading' | 'completed' | 'failed';
  progress: number;
  error?: string;
  fileName?: string;
}

export interface DownloadHistoryItem {
  id: string;
  videoTitle: string;
  author: string;
  videoUrl: string;
  downloadedAt: string;
  fileSize?: string;
}

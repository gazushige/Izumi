// Assets Management UI (見た目のみ・API/DB操作なし)
import { useState } from "react";
import type { Dict } from "../../types";

export interface MockAsset {
  id: string;
  assetKey: string;
  name: string;
  description: string;
  visibility: "public" | "internal";
  contentType: string;
  size: number;
  tags: string[];
  status: "pending" | "ready" | "failed";
  createdAt: string;
}

export interface MockRelease {
  id: string;
  platform: string;
  name: string;
  fileCount: number;
  totalSize: number;
  status: "uploading" | "ready" | "failed";
  createdAt: string;
}

export function AssetsManagementView({ dict, titleId, titleName }: { dict: Dict; titleId: string; titleName: string }) {
  const [tab, setTab] = useState<"assets" | "releases" | "channels">("assets");
  const [visibilityFilter, setVisibilityFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // モーダル状態 (Upload)
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [uploadType, setUploadType] = useState<"file" | "release">("file");
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [releasePlatform, setReleasePlatform] = useState<string>("windows");
  const [releaseVersionName, setReleaseVersionName] = useState<string>("v1.0.0");
  const [fileVisibility, setFileVisibility] = useState<"public" | "internal">("public");
  const [fileAssetName, setFileAssetName] = useState<string>("");
  const [fileAssetKey, setFileAssetKey] = useState<string>("");
  const [fileDescription, setFileDescription] = useState<string>("");
  const [fileTagsInput, setFileTagsInput] = useState<string>("icon, general");
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // モーダル状態 (Edit Asset)
  const [editingAsset, setEditingAsset] = useState<MockAsset | null>(null);
  const [editName, setEditName] = useState<string>("");
  const [editAssetKey, setEditAssetKey] = useState<string>("");
  const [editDescription, setEditDescription] = useState<string>("");
  const [editTagsInput, setEditTagsInput] = useState<string>("");
  const [editReplacementFile, setEditReplacementFile] = useState<File | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // サンプルモックデータ (Assets)
  const [mockAssets, setMockAssets] = useState<MockAsset[]>([
    {
      id: "ast_01",
      assetKey: "icons/sword_flame.png",
      name: "Flame Sword Icon",
      description: "High quality icon for legendary flame sword.",
      visibility: "public",
      contentType: "image/png",
      size: 45000,
      tags: ["icon", "weapon", "fire"],
      status: "ready",
      createdAt: "2026-03-30 12:00:00",
    },
    {
      id: "ast_02",
      assetKey: "config/balance_v2.json",
      name: "Server Balance Config",
      description: "Economy and damage multiplier configurations.",
      visibility: "internal",
      contentType: "application/json",
      size: 12000,
      tags: ["config", "json"],
      status: "ready",
      createdAt: "2026-03-29 10:15:00",
    },
    {
      id: "ast_03",
      assetKey: "portraits/npc_elena.png",
      name: "NPC Elena Portrait",
      description: "Dialogue portrait for Elena in Chapter 1.",
      visibility: "public",
      contentType: "image/png",
      size: 210000,
      tags: ["portrait", "npc", "character"],
      status: "ready",
      createdAt: "2026-03-28 16:45:00",
    },
  ]);

  // 全てのユニークなタグを抽出
  const allAssetTags = Array.from(new Set(mockAssets.flatMap((a) => a.tags)));

  // フィルタリング処理
  const filteredAssets = mockAssets.filter((asset) => {
    const matchesSearch =
      asset.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      asset.assetKey.toLowerCase().includes(searchQuery.toLowerCase()) ||
      asset.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesVisibility = visibilityFilter === "all" || asset.visibility === visibilityFilter;
    const matchesTag = tagFilter === "all" || asset.tags.includes(tagFilter);
    return matchesSearch && matchesVisibility && matchesTag;
  });

  // サンプルモックデータ (Releases - Unity Addressables / Patch DLC)
  const [mockReleases, setMockReleases] = useState<MockRelease[]>([
    {
      id: "rel_win_01",
      platform: "windows",
      name: "v1.0.0-patch1",
      fileCount: 342,
      totalSize: 104857600, // ~100MB
      status: "ready",
      createdAt: "2026-03-30 08:30:00",
    },
    {
      id: "rel_android_01",
      platform: "android",
      name: "v1.0.0-dlc",
      fileCount: 128,
      totalSize: 52428800, // ~50MB
      status: "ready",
      createdAt: "2026-03-27 14:20:00",
    },
  ]);

  // サンプルモックデータ (Channels)
  const [mockChannels, setMockChannels] = useState<Array<{ platform: string; channel: string; releaseName: string; updated: string }>>([
    { platform: "windows", channel: "prod", releaseName: "v1.0.0-patch1", updated: "2026-03-30 08:35:00" },
    { platform: "windows", channel: "stg", releaseName: "v1.0.0-patch1", updated: "2026-03-30 08:35:00" },
    { platform: "windows", channel: "dev", releaseName: "v1.0.0-patch1", updated: "2026-03-30 08:35:00" },
    { platform: "android", channel: "prod", releaseName: "v1.0.0-dlc", updated: "2026-03-27 14:25:00" },
    { platform: "android", channel: "stg", releaseName: "v1.0.0-dlc", updated: "2026-03-27 14:25:00" },
    { platform: "android", channel: "dev", releaseName: "v1.0.0-dlc", updated: "2026-03-27 14:25:00" },
  ]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files);
      setSelectedFiles((prev) => [...prev, ...filesArray]);
      if (!fileAssetName && filesArray[0]) {
        setFileAssetName(filesArray[0].name.replace(/\.[^/.]+$/, ""));
        setFileAssetKey(`uploads/${filesArray[0].name}`);
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      setSelectedFiles((prev) => [...prev, ...filesArray]);
      if (!fileAssetName && filesArray[0]) {
        setFileAssetName(filesArray[0].name.replace(/\.[^/.]+$/, ""));
        setFileAssetKey(`uploads/${filesArray[0].name}`);
      }
    }
  };

  const simulateUpload = () => {
    if (selectedFiles.length === 0) {
      showToast("Please select or drop files/folders first.");
      return;
    }
    setIsUploading(true);
    setUploadProgress(0);

    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setIsUploading(false);
          setShowUploadModal(false);
          setSelectedFiles([]);
          showToast(uploadType === "file" ? "Assets uploaded successfully (Mock)!" : "Release uploaded successfully (Mock)!");
          
          if (uploadType === "file") {
            const parsedTags = fileTagsInput.split(",").map((t) => t.trim()).filter(Boolean);
            const primaryFile = selectedFiles[0];
            const newAsset: MockAsset = {
              id: `ast_${Date.now()}`,
              assetKey: fileAssetKey.trim() || `uploads/${primaryFile?.name || "file.bin"}`,
              name: fileAssetName.trim() || primaryFile?.name || "Uploaded File",
              description: fileDescription.trim(),
              visibility: fileVisibility,
              contentType: primaryFile?.type || "application/octet-stream",
              size: selectedFiles.reduce((acc, f) => acc + f.size, 0),
              tags: parsedTags.length > 0 ? parsedTags : ["general"],
              status: "ready",
              createdAt: new Date().toISOString().replace("T", " ").substring(0, 19),
            };
            setMockAssets([newAsset, ...mockAssets]);
          } else {
            const totalBytes = selectedFiles.reduce((acc, f) => acc + f.size, 0);
            const newRelease: MockRelease = {
              id: `rel_${releasePlatform}_${Date.now()}`,
              platform: releasePlatform,
              name: releaseVersionName,
              fileCount: selectedFiles.length,
              totalSize: totalBytes || 1024000,
              status: "ready",
              createdAt: new Date().toISOString().replace("T", " ").substring(0, 19),
            };
            setMockReleases([newRelease, ...mockReleases]);
          }
          return 100;
        }
        return prev + 20;
      });
    }, 250);
  };

  const handleSaveEditAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;

    const updatedTags = editTagsInput.split(",").map((t) => t.trim()).filter(Boolean);
    const updatedSize = editReplacementFile ? editReplacementFile.size : editingAsset.size;
    const updatedContentType = editReplacementFile ? editReplacementFile.type || editingAsset.contentType : editingAsset.contentType;

    setMockAssets(
      mockAssets.map((a) =>
        a.id === editingAsset.id
          ? {
              ...a,
              name: editName,
              assetKey: editAssetKey,
              description: editDescription,
              tags: updatedTags,
              size: updatedSize,
              contentType: updatedContentType,
            }
          : a
      )
    );

    showToast(`Asset "${editName}" updated successfully (Mock)!`);
    setEditingAsset(null);
    setEditReplacementFile(null);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="space-y-6">
      {/* トースト通知 */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2 animate-bounce">
          <span className="text-emerald-400">✓</span>
          <span className="text-sm font-medium">{toast}</span>
        </div>
      )}

      {/* ヘッダー */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-2xl">🖼️</span>
            <h1 className="text-xl font-bold text-slate-800">Assets & Release Management</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId}) — R2 Storage & Unity Addressables Pipeline.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setUploadType("file");
              setSelectedFiles([]);
              setFileAssetName("");
              setFileAssetKey("");
              setFileDescription("");
              setFileTagsInput("icon, general");
              setShowUploadModal(true);
            }}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"
          >
            <span>☁️</span> Upload Assets / Files
          </button>
          <button
            onClick={() => {
              setUploadType("release");
              setSelectedFiles([]);
              setShowUploadModal(true);
            }}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"
          >
            <span>📦</span> Create Release (DLC/Patch)
          </button>
        </div>
      </div>

      {/* タブ切り替え */}
      <div className="flex border-b border-slate-200 gap-6">
        <button
          onClick={() => setTab("assets")}
          className={`pb-3 text-sm font-semibold transition border-b-2 flex items-center gap-2 ${
            tab === "assets"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <span>📄</span> Single Assets & Icons ({filteredAssets.length})
        </button>
        <button
          onClick={() => setTab("releases")}
          className={`pb-3 text-sm font-semibold transition border-b-2 flex items-center gap-2 ${
            tab === "releases"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <span>📦</span> Build Releases & Addressables ({mockReleases.length})
        </button>
        <button
          onClick={() => setTab("channels")}
          className={`pb-3 text-sm font-semibold transition border-b-2 flex items-center gap-2 ${
            tab === "channels"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <span>🚀</span> Channel Pointers (Prod / Stg / Dev)
        </button>
      </div>

      {/* タブ1: Single Assets */}
      {tab === "assets" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assets by key, name or desc..."
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Visibility:</span>
              <select
                value={visibilityFilter}
                onChange={(e) => setVisibilityFilter(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">All Buckets</option>
                <option value="public">Public (game-public)</option>
                <option value="internal">Internal (game-internal)</option>
              </select>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Tag Filter:</span>
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">All Tags ({mockAssets.length} items)</option>
                {allAssetTags.map((tag) => (
                  <option key={tag} value={tag}>#{tag}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Asset Name / Key & Description</th>
                  <th className="py-3 px-4">Visibility</th>
                  <th className="py-3 px-4">Tags</th>
                  <th className="py-3 px-4">Content Type</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Updated At</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredAssets.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      No assets found matching your filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-blue-50/40 transition group">
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-bold text-slate-900 group-hover:text-blue-600 transition truncate">{asset.name}</div>
                        <div className="text-xs font-mono text-slate-400 truncate">Key: {asset.assetKey}</div>
                        {asset.description && (
                          <div className="text-xs text-slate-500 mt-0.5 italic truncate" title={asset.description}>
                            {asset.description}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          asset.visibility === "public" ? "bg-emerald-100 text-emerald-800" : "bg-purple-100 text-purple-800"
                        }`}>
                          {asset.visibility === "public" ? "🌐 Public" : "🔒 Internal"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {asset.tags.map((t) => (
                            <span key={t} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-mono">
                              #{t}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">{asset.contentType}</td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">{formatBytes(asset.size)}</td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          ● {asset.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-500">{asset.createdAt}</td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setEditingAsset(asset);
                              setEditName(asset.name);
                              setEditAssetKey(asset.assetKey);
                              setEditDescription(asset.description || "");
                              setEditTagsInput(asset.tags.join(", "));
                              setEditReplacementFile(null);
                            }}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => showToast(`Copied public URL for ${asset.name}`)}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition"
                          >
                            URL
                          </button>
                          <button
                            onClick={() => {
                              setMockAssets(mockAssets.filter((a) => a.id !== asset.id));
                              showToast(`Deleted asset ${asset.name}`);
                            }}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* タブ2: Build Releases (Unity Addressables & DLC) */}
      {tab === "releases" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 flex justify-between items-center">
            <div className="text-xs text-slate-500">
              💡 Releases are immutable bundles (e.g. Unity Addressables build catalogs). Once marked <span className="font-semibold text-emerald-600">ready</span>, files cannot be overwritten.
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-500">Platform:</span>
              <select
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
              >
                <option value="all">All Platforms</option>
                <option value="windows">Windows / PC</option>
                <option value="android">Android</option>
                <option value="ios">iOS</option>
                <option value="webgl">WebGL</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {mockReleases.map((rel) => (
              <div key={rel.id} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-md transition flex flex-col justify-between">
                <div>
                  <div className="flex justify-between items-start mb-3">
                    <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-bold rounded-lg text-xs uppercase tracking-wider border border-indigo-200">
                      {rel.platform}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      ● {rel.status} (Immutable)
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">{rel.name}</h3>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">ID: {rel.id}</p>

                  <div className="mt-4 space-y-2 text-xs text-slate-600">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400">Total Files:</span>
                      <span className="font-mono font-semibold">{rel.fileCount} files</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400">Total Size:</span>
                      <span className="font-mono font-semibold">{formatBytes(rel.totalSize)}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-400">Created At:</span>
                      <span className="font-mono">{rel.createdAt}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                  <button
                    onClick={() => showToast(`Copied release base URL for ${rel.name}`)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition"
                  >
                    Copy Base URL
                  </button>
                  <button
                    onClick={() => showToast(`Release ${rel.name} locked as immutable.`)}
                    className="text-xs text-slate-400 hover:text-rose-600 font-medium transition"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* タブ3: Channel Pointers */}
      {tab === "channels" && (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            🚀 Channel pointers instantly route players to specific releases without invalidating CDN caches. Switch between <code className="bg-slate-200 px-1 py-0.5 rounded">prod</code>, <code className="bg-slate-200 px-1 py-0.5 rounded">stg</code>, or <code className="bg-slate-200 px-1 py-0.5 rounded">dev</code> seamlessly.
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100/70 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Platform</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4">Active Release Pointer</th>
                <th className="py-3 px-4">Last Updated</th>
                <th className="py-3 px-4 text-right">Switch Release / Rollback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {mockChannels.map((ch, idx) => (
                <tr key={idx} className="hover:bg-blue-50/40 transition">
                  <td className="py-3.5 px-4 font-bold text-slate-800 uppercase text-xs">{ch.platform}</td>
                  <td className="py-3.5 px-4">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      ch.channel === "prod" ? "bg-rose-100 text-rose-800" :
                      ch.channel === "stg" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"
                    }`}>
                      {ch.channel}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono font-bold text-indigo-600">{ch.releaseName}</td>
                  <td className="py-3.5 px-4 text-xs font-mono text-slate-500">{ch.updated}</td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <select
                        defaultValue={ch.releaseName}
                        onChange={(e) => showToast(`Switched ${ch.platform}:${ch.channel} to release ${e.target.value}`)}
                        className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                      >
                        {mockReleases
                          .filter((r) => r.platform === ch.platform)
                          .map((r) => (
                            <option key={r.id} value={r.name}>{r.name} ({r.id})</option>
                          ))}
                      </select>
                      <button
                        onClick={() => showToast(`Pointer updated for ${ch.platform}:${ch.channel} (Mock)`)}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition shadow-sm"
                      >
                        Deploy
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* アップロードモーダル (Drag & Drop UI) */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 flex flex-col">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <span>{uploadType === "file" ? "☁️ Upload Single Assets / Files" : "📦 Create & Upload Build Release (Addressables)"}</span>
              </h3>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              {uploadType === "release" && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Target Platform</label>
                    <select
                      value={releasePlatform}
                      onChange={(e) => setReleasePlatform(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800"
                    >
                      <option value="windows">Windows / PC</option>
                      <option value="android">Android</option>
                      <option value="ios">iOS</option>
                      <option value="webgl">WebGL</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Version / Release Name</label>
                    <input
                      type="text"
                      value={releaseVersionName}
                      onChange={(e) => setReleaseVersionName(e.target.value)}
                      placeholder="e.g. v1.1.0-patch"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono text-slate-800"
                    />
                  </div>
                </div>
              )}

              {uploadType === "file" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Asset Name</label>
                      <input
                        type="text"
                        value={fileAssetName}
                        onChange={(e) => setFileAssetName(e.target.value)}
                        placeholder="e.g. Flame Sword Icon"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Bucket Visibility</label>
                      <select
                        value={fileVisibility}
                        onChange={(e) => setFileVisibility(e.target.value as any)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800"
                      >
                        <option value="public">Public (game-public)</option>
                        <option value="internal">Internal (game-internal)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Asset Key (Path in Storage)</label>
                    <input
                      type="text"
                      value={fileAssetKey}
                      onChange={(e) => setFileAssetKey(e.target.value)}
                      placeholder="e.g. icons/sword_flame.png"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono text-slate-800"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      The relative path/key inside the R2 storage bucket where this file will be saved.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                      <input
                        type="text"
                        value={fileDescription}
                        onChange={(e) => setFileDescription(e.target.value)}
                        placeholder="Brief summary or notes..."
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tags (Comma-separated)</label>
                      <input
                        type="text"
                        value={fileTagsInput}
                        onChange={(e) => setFileTagsInput(e.target.value)}
                        placeholder="icon, weapon, fire"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono text-slate-800"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ドラッグ＆ドロップエリア */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  {uploadType === "file" ? "Select File or Drop Here" : "Select Addressables Folder / Bundle Files"}
                </label>
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center transition cursor-pointer flex flex-col items-center justify-center ${
                    dragActive ? "border-blue-500 bg-blue-50/50" : "border-slate-300 bg-slate-50 hover:bg-slate-100/50"
                  }`}
                  onClick={() => document.getElementById("hiddenFileInput")?.click()}
                >
                  <input
                    id="hiddenFileInput"
                    type="file"
                    multiple
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <span className="text-3xl mb-1">📁</span>
                  <p className="text-sm font-bold text-slate-700">Drag & drop files or folders here, or click to browse</p>
                  <p className="text-xs text-slate-400 mt-0.5">Supports Unity Addressables bundles, JSON configs, textures</p>
                </div>
              </div>

              {/* 選択されたファイル一覧 */}
              {selectedFiles.length > 0 && (
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 max-h-32 overflow-y-auto space-y-1">
                  <div className="text-xs font-bold text-slate-600 mb-1">Selected Files ({selectedFiles.length}):</div>
                  {selectedFiles.map((file, idx) => (
                    <div key={idx} className="flex justify-between items-center text-xs font-mono bg-white px-2.5 py-1.5 rounded border border-slate-200">
                      <span className="truncate max-w-xs text-slate-700">{file.name}</span>
                      <span className="text-slate-400">{formatBytes(file.size)}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* アップロードプログレス */}
              {isUploading && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-slate-600">
                    <span>Uploading directly to R2 Storage (Signed PUT)...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-600 h-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  disabled={isUploading}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={simulateUpload}
                  disabled={isUploading || selectedFiles.length === 0}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold transition shadow-sm"
                >
                  {isUploading ? "Uploading..." : `Upload (${selectedFiles.length} files)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* アセット編集モーダル (Edit Asset / Metadata & File Replacement) */}
      {editingAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="text-lg font-bold">Edit Asset: {editingAsset.name}</h3>
              <button
                onClick={() => setEditingAsset(null)}
                className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditAsset} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Asset Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Asset Key (Path in Storage)</label>
                <input
                  type="text"
                  required
                  value={editAssetKey}
                  onChange={(e) => setEditAssetKey(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Detailed notes or description..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tags (Comma-separated)</label>
                <input
                  type="text"
                  value={editTagsInput}
                  onChange={(e) => setEditTagsInput(e.target.value)}
                  placeholder="icon, weapon, fire"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono text-slate-800"
                />
              </div>

              {/* ファイル差し替えセクション */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-700 uppercase">Replace Binary File (Optional)</label>
                <div className="flex items-center gap-3">
                  <input
                    type="file"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setEditReplacementFile(e.target.files[0]);
                      }
                    }}
                    className="text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 transition"
                  />
                </div>
                {editReplacementFile ? (
                  <p className="text-xs font-mono text-emerald-600 font-semibold">
                    New file selected: {editReplacementFile.name} ({formatBytes(editReplacementFile.size)})
                  </p>
                ) : (
                  <p className="text-xs text-slate-400">
                    Current file: {formatBytes(editingAsset.size)} ({editingAsset.contentType}). Leave empty to keep existing binary.
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingAsset(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

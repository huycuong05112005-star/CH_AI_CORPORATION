import type { FileAssetDto } from '@ch/contracts';
import { Badge, Button } from '@ch/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { apiFetch, apiFetchBlob, apiUploadFile } from '../api-client.js';
import { useAuthStore } from '../auth-store.js';
import { EmptyState, ErrorBanner, LoadingCard } from './StatePanels.js';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileAttachmentsPanel({
  listPath,
  uploadPath,
  queryKey
}: {
  listPath: string;
  uploadPath: string;
  queryKey: unknown[];
}) {
  const queryClient = useQueryClient();
  const canUpload = useAuthStore((s) => s.hasPermission('files:upload'));
  const canDelete = useAuthStore((s) => s.hasPermission('files:delete'));
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [downloadError, setDownloadError] = useState<unknown>(null);

  const filesQuery = useQuery({
    queryKey,
    queryFn: () => apiFetch<FileAssetDto[]>(listPath)
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => apiUploadFile<FileAssetDto>(uploadPath, file),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['activity-feed'] });
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (fileId: string) =>
      apiFetch<FileAssetDto>(`/files/${fileId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['activity-feed'] });
    }
  });

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadMutation.mutate(file);
    }
  };

  const handleDownload = async (asset: FileAssetDto) => {
    setDownloadError(null);
    try {
      const blob = await apiFetchBlob(`/files/${asset.id}/download`);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = asset.originalFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setDownloadError(error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3 text-xs">
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">Deliverables & Local Object Storage</p>
          <p className="text-muted-foreground">
            Allowed: PDF, TXT, CSV, MD, JSON, PNG, JPG, WEBP, DOCX, XLSX, PPTX. Magic-byte
            content checks active; automated antivirus scanning is NOT_INTEGRATED in Phase 1.3.
          </p>
        </div>
        {canUpload && (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Upload deliverable file"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              size="sm"
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              {uploadMutation.isPending ? 'Uploading...' : 'Upload File'}
            </Button>
          </div>
        )}
      </div>

      {uploadMutation.isError && <ErrorBanner error={uploadMutation.error} title="Upload Failed" />}
      {deleteMutation.isError && <ErrorBanner error={deleteMutation.error} title="Delete Failed" />}
      {Boolean(downloadError) && <ErrorBanner error={downloadError} title="Download Failed" />}

      {filesQuery.isLoading ? (
        <LoadingCard label="Loading deliverables..." />
      ) : filesQuery.isError ? (
        <ErrorBanner error={filesQuery.error} title="Failed to Load Deliverables" />
      ) : filesQuery.data && filesQuery.data.length === 0 ? (
        <EmptyState
          title="No deliverables attached yet"
          description="Upload documents or specification files to store them cleanly with SHA-256 verification."
        />
      ) : (
        <div className="divide-y divide-border rounded-md border border-border">
          {filesQuery.data?.map((asset) => (
            <div
              key={asset.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate font-semibold">{asset.originalFilename}</span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {formatBytes(asset.sizeBytes)}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {asset.mimeType}
                  </Badge>
                </div>
                <p className="truncate font-mono text-[11px] text-muted-foreground" title={asset.sha256Checksum}>
                  SHA-256: {asset.sha256Checksum} · By {asset.uploadedByName ?? 'User'} ·{' '}
                  {new Date(asset.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownload(asset)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
                {canDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-rose-700 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(asset.id)}
                    aria-label={`Delete ${asset.originalFilename}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

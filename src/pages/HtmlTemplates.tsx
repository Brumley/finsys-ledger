import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Upload, Image as ImageIcon, FileText, FileCode, Eye, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader as DialogHeaderUI,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

const IMG_EXT = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".bmp", ".ico"];

function fileMatch(extArr, name) {
  const lower = name.toLowerCase();
  return extArr.some((ext) => lower.endsWith(ext));
}

function FileSection({
  label,
  icon,
  files = [],
  accept = "",
  onUpload,
}) {
  // Matches look/tone of Contacts/HTML Template
  const [uploadDialog, setUploadDialog] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  function handleInput(e) {
    setSelectedFiles(Array.from(e.target.files || []));
  }
  async function handleUpload(e) {
    e.preventDefault();
    if (!selectedFiles.length) return;
    toast.loading(`Uploading ${label}...`);
    let uploaded = 0, failed = 0;
    for (const file of selectedFiles) {
      const { error } = await supabase.storage.from("templates").upload(file.name, file, { upsert: true });
      if (error) {
        failed++;
        toast.error(`Failed: ${file.name} (${error.message})`);
      } else {
        uploaded++;
      }
    }
    toast.success(`Uploaded ${uploaded} file(s).` + (failed ? ` ${failed} failed.` : ""));
    setUploadDialog(false);
    setSelectedFiles([]);
    onUpload();
  }
  async function handleDelete(name) {
    if (!window.confirm(`Are you sure you want to delete ${name}?`)) return;
    const { error } = await supabase.storage.from("templates").remove([name]);
    if (error) {
      toast.error("Failed to delete: " + error.message);
    } else {
      toast.success("File deleted");
      onUpload(); // Reload list
    }
  }
  function handlePreview(name) {
    const url = supabase.storage.from("templates").getPublicUrl(name).data.publicUrl;
    window.open(url, "_blank", "noopener,noreferrer");
  }
  return (
    <Card className="mb-8 bg-card/80 shadow">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-3">
          {icon}
          <CardTitle className="text-lg tracking-tight text-primary">{label}</CardTitle>
        </div>
        <Dialog open={uploadDialog} onOpenChange={setUploadDialog}>
          <DialogTrigger asChild>
            <Button size="sm" variant="secondary" className="gap-2">
              <Upload className="w-4 h-4" /> Bulk Upload
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeaderUI>
              <DialogTitle>Bulk Upload {label}</DialogTitle>
              <DialogDescription>Select files to store as {label.toLowerCase()}.</DialogDescription>
            </DialogHeaderUI>
            <form onSubmit={handleUpload} className="space-y-6">
              <input type="file" accept={accept} multiple onChange={handleInput} className="block w-full font-mono text-sm" />
              {selectedFiles.length > 0 && (
                <div className="bg-muted/50 rounded p-2 ml-1 text-xs">
                  <b>Files Selected:</b>
                  <ul className="pl-4 list-disc">
                    {selectedFiles.map((f) => (
                      <li key={f.name}>{f.name}</li>
                    ))}
                  </ul>
                </div>
              )}
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="ghost">
                    Cancel
                  </Button>
                </DialogClose>
                <Button type="submit" variant="default" disabled={!selectedFiles.length}>Upload</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {files.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground">No {label.toLowerCase()} uploaded.</div>
        ) : (
          <ul className="divide-y pt-1">
            {files.map((file) => (
              <li key={file.name} className="py-2 px-2 flex items-center gap-2">
                <span className="font-mono text-base text-primary truncate max-w-[44vw]">{file.name}</span>
                <span className="ml-auto flex gap-2">
                  <Button
                    size="icon"
                    variant="secondary"
                    title="Preview File"
                    onClick={() => handlePreview(file.name)}
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="destructive"
                    title="Delete File"
                    onClick={() => handleDelete(file.name)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function HtmlTemplates() {
  const [allFiles, setAllFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  async function loadFiles() {
    setLoading(true);
    const { data, error } = await supabase.storage.from("templates").list("", { limit: 500 });
    if (error) {
      toast.error("Error loading files: " + error.message);
      setAllFiles([]);
    } else {
      setAllFiles(data || []);
    }
    setLoading(false);
  }
  useEffect(() => { loadFiles(); }, []);

  // Categorize by extension
  const htmlFiles = allFiles.filter(f => f.name.toLowerCase().endsWith(".html"));
  const cssFiles = allFiles.filter(f => f.name.toLowerCase().endsWith(".css"));
  const imgFiles = allFiles.filter(f => fileMatch(IMG_EXT, f.name));

  return (
    <div className="min-h-screen flex flex-col items-center bg-gradient-to-br from-background from-40% to-primary/5 py-10 px-2">
      <div className="w-full max-w-3xl">
        <FileSection
          label="HTML Templates"
          icon={<FileText className="w-6 h-6 text-primary" />}
          files={htmlFiles}
          accept=".html"
          onUpload={loadFiles}
        />
        <FileSection
          label="CSS Assets"
          icon={<FileCode className="w-6 h-6 text-primary" />}
          files={cssFiles}
          accept=".css"
          onUpload={loadFiles}
        />
        <FileSection
          label="Images"
          icon={<ImageIcon className="w-6 h-6 text-primary" />}
          files={imgFiles}
          accept="image/*"
          onUpload={loadFiles}
        />
      </div>
    </div>
  );
}
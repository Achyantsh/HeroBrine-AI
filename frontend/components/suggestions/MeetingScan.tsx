"use client"

import { useState } from "react"
import { FileText, Loader2 } from "lucide-react"
import { useDropzone } from "react-dropzone"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { errorText, suggestionService, type Suggestion } from "@/services/assistantService"

const MAX_BYTES = 20 * 1024 * 1024

/** Paste meeting notes, or drop a transcript or recording from Teams, Meet or Zoom. */
export function MeetingScan({ onFound }: { onFound: (pending: Suggestion[]) => void }) {
  const [text, setText] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [scanning, setScanning] = useState(false)

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    noClick: true,
    noKeyboard: true,
    multiple: false,
    maxSize: MAX_BYTES,
    accept: {
      "text/plain": [".txt", ".srt", ".md"],
      "text/vtt": [".vtt"],
      "application/pdf": [".pdf"],
      "audio/*": [".mp3", ".wav", ".m4a", ".ogg", ".flac"],
    },
    onDropAccepted: ([dropped]) => setFile(dropped),
    onDropRejected: ([rejection]) =>
      toast.error(
        rejection.errors[0].code === "file-too-large"
          ? "File is too large. The limit is 20 MB."
          : "Use a .vtt, .txt, .srt, .md, .pdf or audio file."
      ),
  })

  async function scan() {
    setScanning(true)
    try {
      const pending = await suggestionService.scanMeeting(file ? { file } : { text: text.trim() })
      onFound(pending)
      setText("")
      setFile(null)
      toast.success(
        pending.length ? "Done. Check the suggestions below." : "No commitments of yours in there."
      )
    } catch (error) {
      toast.error(errorText(error, "Couldn't read that. Please try again."))
    } finally {
      setScanning(false)
    }
  }

  return (
    <section
      {...getRootProps()}
      aria-labelledby="meeting-title"
      className={cn(
        "rounded-2xl border border-border bg-card p-2 transition-colors duration-150",
        isDragActive && "border-signal bg-signal/5"
      )}
    >
      <input {...getInputProps()} />
      <h2 id="meeting-title" className="px-3 pb-2 pt-3 text-sm font-medium text-foreground">
        After a meeting
      </h2>
      <div className="rounded-lg border border-border bg-background focus-within:border-signal/60">
        {file ? (
          <div className="flex min-h-24 items-center gap-3 px-4 text-sm text-foreground">
            <FileText className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <Button variant="ghost" size="sm" onClick={() => setFile(null)} disabled={scanning}>
              Remove
            </Button>
          </div>
        ) : (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={scanning}
            rows={3}
            aria-label="Meeting notes or transcript"
            placeholder="Paste the transcript or your notes, or drop a transcript or recording from Teams, Meet or Zoom"
            className="block min-h-24 w-full resize-none bg-transparent px-4 pt-3 text-[15px] leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-50"
          />
        )}
        <div className="flex items-center justify-between gap-3 px-2 pb-2">
          <Button variant="ghost" size="sm" onClick={open} disabled={scanning}>
            Choose a file
          </Button>
          <Button size="sm" onClick={scan} disabled={scanning || (!file && !text.trim())}>
            {scanning && <Loader2 className="size-3.5 animate-spin" />}
            {scanning ? "Reading" : "Find commitments"}
          </Button>
        </div>
      </div>
    </section>
  )
}

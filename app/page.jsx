'use client';

// 🔧 IMPORTANT:
// Paste your full Canvas React code below this line
// import React, { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Camera,
  Download,
  FileJson,
  Mail,
  Printer,
  Save,
  Trash2,
  Wand2,
  AlertTriangle,
  CheckCircle2,
  ScanLine,
  X,
  Loader2,
  Link2,
  Copy,
} from "lucide-react";

import { BrowserMultiFormatReader, NotFoundException } from "@zxing/browser";
/**
 * Vehicle Health Report Worksheet (iPad-friendly)
 * - Works as a mobile-first web app; add to Home Screen on iPad Safari.
 * - Captures photos (camera or file picker) and notes.
 * - Generates a printable report (PDF via Share/Print).
 * - Can draft an email via mailto (attachments not possible via mailto; export PDF then attach).
 */

// --- Utilities
const uid = () => Math.random().toString(16).slice(2) + Date.now().toString(16);
function normalizeVin(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^A-HJ-NPR-Z0-9]/g, "");
}

function isValidVin(v) {
  return normalizeVin(v).length === 17;
}

function firstNonEmpty(...vals) {
  for (const v of vals) {
    const s = String(v ?? "").trim();
    if (s && s !== "Not Applicable" && s !== "0") return s;
  }
  return "";
}

function toNumber(val) {
  const n = Number(String(val ?? "").trim());
  return Number.isFinite(n) ? n : null;
}

function buildEngineString(row) {
  const dispL = toNumber(row?.DisplacementL);
  const dispCC = toNumber(row?.DisplacementCC);
  const liters = dispL != null ? dispL : (dispCC ? dispCC / 1000 : null);
  const cyl = firstNonEmpty(row?.EngineCylinders);
  const fuel = firstNonEmpty(row?.FuelTypePrimary);
  const engModel = firstNonEmpty(row?.EngineModel);
  const config = firstNonEmpty(row?.EngineConfiguration);

  const parts = [];
  if (liters) parts.push(`${liters.toFixed(1)}L`);
  if (cyl) parts.push(`${cyl}cyl`);
  if (config) parts.push(config);
  if (fuel) parts.push(fuel);
  if (engModel) parts.push(engModel);
  return parts.join(" ").trim();
}

async function decodeVinNhtsa(vin) {
  const v = normalizeVin(vin);
  const url = `https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvaluesextended/${encodeURIComponent(v)}?format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`VIN decode failed (${res.status})`);

  const data = await res.json();
  const row = data?.Results?.[0];
  if (!row) throw new Error("VIN decode returned no results");
  return row;
}
function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function formatDate(d) {
  try {
    const dt = typeof d === "string" ? new Date(d) : d;
    return dt.toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return String(d ?? "");
  }
}

function scoreLabel(score) {
  if (score >= 90) return { text: "Excellent", tone: "bg-green-100 text-green-800" };
  if (score >= 75) return { text: "Good", tone: "bg-emerald-100 text-emerald-800" };
  if (score >= 60) return { text: "Fair", tone: "bg-amber-100 text-amber-900" };
  if (score >= 40) return { text: "Needs Attention", tone: "bg-orange-100 text-orange-900" };
  return { text: "High Risk", tone: "bg-red-100 text-red-800" };
}

// --- Default worksheet schema
const SECTION_TEMPLATES = [
  {
    id: "identity",
    title: "Vehicle Identity & Basics",
    weight: 0,
    items: [
      { id: "vin", label: "VIN", type: "text" },
      { id: "year", label: "Year", type: "text" },
      { id: "make", label: "Make", type: "text" },
      { id: "model", label: "Model", type: "text" },
      { id: "trim", label: "Trim", type: "text" },
      { id: "mileage", label: "Odometer (mi/km)", type: "text" },
      { id: "engine", label: "Engine / Drivetrain", type: "text" },
      { id: "trans", label: "Transmission", type: "text" },
      { id: "awd", label: "Drive Type", type: "select", options: ["FWD", "RWD", "AWD", "4WD", "Other"] },
      { id: "plate", label: "Plate / Stock #", type: "text" },
    ],
  },
  {
    id: "roadtest",
    title: "Road Test",
    weight: 18,
    items: [
      { id: "start_cold", label: "Cold start behavior", type: "rating" },
      { id: "idle", label: "Idle quality / misfire", type: "rating" },
      { id: "accel", label: "Acceleration / power delivery", type: "rating" },
      { id: "trans_shift", label: "Shift quality (auto) / clutch (manual)", type: "rating" },
      { id: "brakes", label: "Brake feel / pull / noise", type: "rating" },
      { id: "steering", label: "Steering feel / alignment", type: "rating" },
      { id: "suspension", label: "Suspension noises / ride", type: "rating" },
      { id: "vibration", label: "Vibration at speed", type: "rating" },
    ],
  },
  {
    id: "engine",
    title: "Engine & Underhood",
    weight: 20,
    items: [
      { id: "fluids", label: "Fluid levels/condition", type: "rating" },
      { id: "leaks", label: "Leaks (oil/coolant/PS)", type: "rating" },
      { id: "belts", label: "Belts/hoses condition", type: "rating" },
      { id: "cooling", label: "Cooling system / overheating signs", type: "rating" },
      { id: "battery", label: "Battery / charging", type: "rating" },
      { id: "dtc", label: "DTCs / warning lights", type: "tri" },
    ],
  },
  {
    id: "transdriveline",
    title: "Transmission / Driveline",
    weight: 12,
    items: [
      { id: "fluid", label: "Fluid condition / leaks", type: "rating" },
      { id: "mounts", label: "Mounts / CV / U-joints", type: "rating" },
      { id: "noise", label: "Noise under load/coast", type: "rating" },
      { id: "awd_sys", label: "AWD/4WD operation", type: "rating" },
    ],
  },
  {
    id: "brakeswheels",
    title: "Brakes / Wheels / Tires",
    weight: 12,
    items: [
      { id: "pads", label: "Pads/rotors wear", type: "rating" },
      { id: "parking", label: "Parking brake", type: "rating" },
      { id: "tires", label: "Tire wear pattern / tread", type: "rating" },
      { id: "wheels", label: "Wheels / lug condition", type: "rating" },
    ],
  },
  {
    id: "body",
    title: "Body / Frame / Exterior",
    weight: 14,
    items: [
      { id: "rust", label: "Rust / corrosion", type: "rating" },
      { id: "paint", label: "Paint / panels / prior repair", type: "rating" },
      { id: "glass", label: "Glass / lights / wipers", type: "rating" },
      { id: "underbody", label: "Underbody / frame damage", type: "rating" },
    ],
  },
  {
    id: "interior",
    title: "Interior / Comfort",
    weight: 8,
    items: [
      { id: "seats", label: "Seats / belts", type: "rating" },
      { id: "hvac", label: "HVAC heat/AC", type: "rating" },
      { id: "infotain", label: "Infotainment / speakers", type: "rating" },
      { id: "warning", label: "Airbag / safety lights", type: "tri" },
    ],
  },
  {
    id: "electrical",
    title: "Electrical / Diagnostics",
    weight: 10,
    items: [
      { id: "scan", label: "Scan tool checks (modules)", type: "rating" },
      { id: "charging", label: "Alternator/charging under load", type: "rating" },
      { id: "parasitic", label: "Parasitic drain suspicion", type: "tri" },
      { id: "features", label: "Power windows/locks/lights", type: "rating" },
    ],
  },
  {
    id: "docs",
    title: "History / Documentation",
    weight: 6,
    items: [
      { id: "service", label: "Service records present", type: "tri" },
      { id: "accidents", label: "Accident/Title concerns", type: "tri" },
      { id: "owners", label: "Owner count / usage notes", type: "text" },
    ],
  },
];

const TRI_OPTIONS = [
  { v: "ok", label: "OK" },
  { v: "na", label: "N/A" },
  { v: "issue", label: "Issue" },
];

function defaultReport() {
  return {
    meta: {
      reportId: uid(),
      createdAt: new Date().toISOString(),
      inspector: "",
      location: "",
      customerName: "",
      customerEmail: "",
      purpose: "Pre-purchase inspection",
    },
    vehicle: {
      vin: "",
      year: "",
      make: "",
      model: "",
      trim: "",
      mileage: "",
      engine: "",
      trans: "",
      awd: "",
      plate: "",
    },
    sections: SECTION_TEMPLATES.filter((s) => s.id !== "identity").map((s) => ({
      id: s.id,
      title: s.title,
      weight: s.weight,
      items: s.items.map((it) => ({
        id: it.id,
        label: it.label,
        type: it.type,
        value: it.type === "rating" ? 3 : it.type === "tri" ? "na" : "",
        notes: "",
        severity: 1, // 1-5 for issues; used when item is weak
      })),
    })),
    photos: [], // { id, dataUrl, caption, category }
    summary: {
      overallNotes: "",
      priorityFindings: [], // array of strings
      recommendedActions: "",
    },
    settings: {
      ratingScale: 5,
      issueThreshold: 2, // <=2 considered issue
      includePhotosInReport: true,
    },
  };
}

function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore
    }
  }, [key, value]);

  return [value, setValue];
}

function Rating({ value, onChange, max = 5 }) {
  const v = clamp(Number(value ?? 0), 1, max);
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1">
        {Array.from({ length: max }).map((_, i) => {
          const n = i + 1;
          const active = n <= v;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              className={`h-8 w-8 rounded-full border text-sm transition ${active ? "bg-black text-white" : "bg-white"}`}
              aria-label={`Set rating ${n} of ${max}`}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="text-sm text-muted-foreground">{v}/{max}</div>
    </div>
  );
}

function Tri({ value, onChange }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-[160px]">
        <SelectValue placeholder="Select" />
      </SelectTrigger>
      <SelectContent>
        {TRI_OPTIONS.map((o) => (
          <SelectItem key={o.v} value={o.v}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Field({ label, children, hint }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label className="text-sm">{label}</Label>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

function chipTone(kind) {
  if (kind === "ok") return "bg-green-100 text-green-800";
  if (kind === "issue") return "bg-red-100 text-red-800";
  return "bg-zinc-100 text-zinc-700";
}

function computeScores(report) {
  const { ratingScale, issueThreshold } = report.settings;
  const sections = report.sections;

  const bySection = sections.map((s) => {
    const ratables = s.items.filter((it) => it.type === "rating");
    const tris = s.items.filter((it) => it.type === "tri");

    // Rating score normalized to 100
    const ratingScore = ratables.length
      ? (ratables.reduce((a, it) => a + clamp(Number(it.value ?? 0), 1, ratingScale), 0) / (ratables.length * ratingScale)) * 100
      : 100;

    // Tri penalties: issue counts as 0, ok as 1, na ignored
    const triConsidered = tris.filter((t) => t.value !== "na");
    const triScore = triConsidered.length
      ? (triConsidered.reduce((a, it) => a + (it.value === "ok" ? 1 : 0), 0) / triConsidered.length) * 100
      : 100;

    // Blend
    const score = Math.round(0.8 * ratingScore + 0.2 * triScore);

    const issues = [
      ...ratables.filter((it) => clamp(Number(it.value ?? 0), 1, ratingScale) <= issueThreshold),
      ...tris.filter((it) => it.value === "issue"),
    ];

    return {
      id: s.id,
      title: s.title,
      weight: s.weight,
      score,
      issues,
    };
  });

  const totalWeight = bySection.reduce((a, s) => a + (s.weight || 0), 0) || 1;
  const overall = Math.round(
    bySection.reduce((a, s) => a + (s.score * (s.weight || 0)) / totalWeight, 0)
  );

  return { overall, bySection };
}

function makeEmailDraft({ report, scores }) {
  const v = report.vehicle;
  const meta = report.meta;

  const title = [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ").trim() || "Vehicle";
  const subject = `Vehicle Health Report: ${title}`;

  const topIssues = scores.bySection
    .flatMap((s) => s.issues.map((it) => ({ section: s.title, label: it.label, notes: it.notes })))
    .slice(0, 12);

  const lines = [];
  lines.push(`Vehicle: ${title}`);
  if (v.vin) lines.push(`VIN: ${v.vin}`);
  if (v.mileage) lines.push(`Odometer: ${v.mileage}`);
  lines.push(`Inspection: ${formatDate(meta.createdAt)}`);
  if (meta.inspector) lines.push(`Inspector: ${meta.inspector}`);
  if (meta.location) lines.push(`Location: ${meta.location}`);
  lines.push("");
  lines.push(`Overall Score: ${scores.overall}/100 (${scoreLabel(scores.overall).text})`);
  lines.push("");
  lines.push("Section Scores:");
  for (const s of scores.bySection) {
    lines.push(`- ${s.title}: ${s.score}/100`);
  }
  lines.push("");
  if (topIssues.length) {
    lines.push("Priority Findings:");
    for (const it of topIssues) {
      const note = it.notes ? ` — ${it.notes}` : "";
      lines.push(`- ${it.section}: ${it.label}${note}`);
    }
    lines.push("");
  }
  if (report.summary.recommendedActions) {
    lines.push("Recommended Actions:");
    lines.push(report.summary.recommendedActions);
    lines.push("");
  }
  lines.push("(Tip: To send photos and the full report, export/print to PDF and attach it to this email.)");

  return { subject, body: lines.join("\n") };
}

function safeMailto(email, subject, body) {
  const to = email || "";
  const params = new URLSearchParams({
    subject: subject || "",
    body: body || "",
  });
  return `mailto:${encodeURIComponent(to)}?${params.toString()}`;
}

function downloadText(filename, text, mime = "application/json") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function dataUrlToBlob(dataUrl) {
  const [meta, b64] = dataUrl.split(",");
  const mime = meta.match(/data:(.*?);base64/)?.[1] || "image/jpeg";
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

async function shareReport({ title, text, files }) {
  // iPad support varies by iOS version.
  // If navigator.share exists, try it; otherwise fallback to print/export.
  if (navigator.share) {
    try {
      if (files?.length && navigator.canShare?.({ files })) {
        await navigator.share({ title, text, files });
      } else {
        await navigator.share({ title, text });
      }
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function ReportPrintView({ report, scores }) {
  const v = report.vehicle;
  const meta = report.meta;

  const title = [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ").trim() || "Vehicle";

  const topIssues = scores.bySection
    .flatMap((s) => s.issues.map((it) => ({ section: s.title, ...it })))
    .slice(0, 25);

  return (
    <div className="print:!block hidden print:block">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-page { padding: 0; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
        .report h1{font-size:22px;font-weight:700;margin-bottom:4px}
        .report h2{font-size:16px;font-weight:700;margin-top:14px;margin-bottom:6px}
        .report p, .report li{font-size:12px;line-height:1.45}
        .report table{width:100%;border-collapse:collapse;font-size:12px}
        .report td,.report th{border:1px solid #e4e4e7;padding:6px;vertical-align:top}
        .report .muted{color:#52525b}
        .report .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;border:1px solid #e4e4e7}
        .report .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        .report .photos{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        .report img{width:100%;height:auto;border-radius:10px;border:1px solid #e4e4e7}
      `}</style>

      <div className="report print-page">
        <h1>{title} — Vehicle Health Report</h1>
        <p className="muted">
          Report ID: {report.meta.reportId} • Created: {formatDate(meta.createdAt)}
          {meta.inspector ? ` • Inspector: ${meta.inspector}` : ""}
          {meta.location ? ` • Location: ${meta.location}` : ""}
        </p>

        <div className="grid" style={{ marginTop: 10 }}>
          <div>
            <h2>Vehicle Details</h2>
            <table>
              <tbody>
                <tr><th>VIN</th><td>{v.vin || "—"}</td></tr>
                <tr><th>Year/Make/Model</th><td>{[v.year, v.make, v.model].filter(Boolean).join(" ") || "—"}</td></tr>
                <tr><th>Trim</th><td>{v.trim || "—"}</td></tr>
                <tr><th>Odometer</th><td>{v.mileage || "—"}</td></tr>
                <tr><th>Engine/Drivetrain</th><td>{v.engine || "—"}</td></tr>
                <tr><th>Transmission</th><td>{v.trans || "—"}</td></tr>
                <tr><th>Drive Type</th><td>{v.awd || "—"}</td></tr>
                <tr><th>Plate/Stock</th><td>{v.plate || "—"}</td></tr>
              </tbody>
            </table>
          </div>

          <div>
            <h2>Overall Result</h2>
            <p>
              <span className="badge">Score: {scores.overall}/100</span> • <strong>{scoreLabel(scores.overall).text}</strong>
            </p>
            <table style={{ marginTop: 8 }}>
              <thead>
                <tr><th>Section</th><th>Score</th></tr>
              </thead>
              <tbody>
                {scores.bySection.map((s) => (
                  <tr key={s.id}>
                    <td>{s.title}</td>
                    <td>{s.score}/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <h2>Priority Findings</h2>
        {topIssues.length ? (
          <ul>
            {topIssues.map((it, idx) => (
              <li key={idx}>
                <strong>{it.section}:</strong> {it.label}
                {it.notes ? ` — ${it.notes}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No issues flagged based on the current thresholds.</p>
        )}

        <h2>Inspector Summary</h2>
        <p>{report.summary.overallNotes || "—"}</p>

        <h2>Recommended Actions</h2>
        <p>{report.summary.recommendedActions || "—"}</p>

        <h2>Worksheet Detail</h2>
        {report.sections.map((sec) => (
          <div key={sec.id} style={{ marginTop: 10 }}>
            <p><strong>{sec.title}</strong> <span className="muted">(Weight {sec.weight}%)</span></p>
            <table>
              <thead>
                <tr>
                  <th style={{ width: "28%" }}>Item</th>
                  <th style={{ width: "12%" }}>Result</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {sec.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.label}</td>
                    <td>
                      {it.type === "rating" ? `${it.value}/${report.settings.ratingScale}` : (it.value === "ok" ? "OK" : it.value === "issue" ? "Issue" : "N/A")}
                    </td>
                    <td>{it.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        {report.settings.includePhotosInReport && report.photos.length ? (
          <>
            <h2>Photos</h2>
            <div className="photos">
              {report.photos.slice(0, 12).map((p) => (
                <div key={p.id}>
                  <img src={p.dataUrl} alt={p.caption || "Vehicle photo"} />
                  <p className="muted" style={{ marginTop: 4 }}>{p.category ? `[${p.category}] ` : ""}{p.caption || ""}</p>
                </div>
              ))}
            </div>
            {report.photos.length > 12 ? (
              <p className="muted" style={{ marginTop: 6 }}>Showing first 12 photos. Export JSON for full photo set.</p>
            ) : null}
          </>
        ) : null}

        <p className="muted" style={{ marginTop: 14 }}>
          Generated with Vehicle Health Report Worksheet.
        </p>
      </div>
    </div>
  );
}

export default function VehicleHealthWorksheetApp() {
  const [report, setReport] = useLocalStorage("vhr_report_v1", defaultReport());
  const [activeTab, setActiveTab] = useState("worksheet");
  const fileInputRef = useRef(null);
// VIN scan/decode state
const [vinBusy, setVinBusy] = useState(false);
const [vinMsg, setVinMsg] = useState("");
const [vinErr, setVinErr] = useState("");

const [scanOpen, setScanOpen] = useState(false);
const [scanHint, setScanHint] = useState("");

const scanVideoRef = useRef(null);
const zxingRef = useRef(null);
const scanTimeoutRef = useRef(null);

  // Share-link backup state (no login)
  const [shareBusy, setShareBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [shareErr, setShareErr] = useState("");
  const scores = useMemo(() => computeScores(report), [report]);
  const title = useMemo(() => {
    const v = report.vehicle;
    const t = [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ").trim();
    return t || "Vehicle";
  }, [report.vehicle]);

  function updateVehicle(key, val) {
    setReport((r) => ({ ...r, vehicle: { ...r.vehicle, [key]: val } }));
  }
async function runVinDecode(vinInput) {
  const vin = normalizeVin(vinInput != null ? vinInput : report.vehicle.vin);
  setVinErr("");
  setVinMsg("");

  if (!isValidVin(vin)) {
    setVinErr("VIN must be 17 characters (letters/numbers; no I/O/Q).");
    return;
  }

  setVinBusy(true);
  try {
    const row = await decodeVinNhtsa(vin);

    const decoded = {
      year: firstNonEmpty(row.ModelYear),
      make: firstNonEmpty(row.Make),
      model: firstNonEmpty(row.Model),
      trim: firstNonEmpty(row.Trim, row.Series),
      engine: buildEngineString(row),
      trans: firstNonEmpty(row.TransmissionStyle, row.TransmissionSpeeds),
      drive: firstNonEmpty(row.DriveType),
    };

    // Only overwrite blanks so you can still edit manually
    setReport((r) => {
      const v = r.vehicle;
      return {
        ...r,
        vehicle: {
          ...v,
          vin,
          year: v.year || decoded.year,
          make: v.make || decoded.make,
          model: v.model || decoded.model,
          trim: v.trim || decoded.trim,
          engine: v.engine || decoded.engine,
          trans: v.trans || decoded.trans,
          awd: v.awd || decoded.drive,
        },
      };
    });

    const label = [decoded.year, decoded.make, decoded.model].filter(Boolean).join(" ");
    setVinMsg(label ? `Decoded & populated: ${label}` : "Decoded VIN (limited data).");
  } catch (e) {
    setVinErr(e?.message || "VIN decode failed.");
  } finally {
    setVinBusy(false);
  }
}

function stopVinScan() {
  try { zxingRef.current?.reset?.(); } catch {}
  if (scanTimeoutRef.current) {
    clearTimeout(scanTimeoutRef.current);
    scanTimeoutRef.current = null;
  }
  setScanOpen(false);
}

async function startVinScan() {
  setVinErr("");
  setVinMsg("");
  setScanHint(
    "Point the camera at the VIN barcode (often on driver door jamb or windshield).\n" +
    "Tip: good lighting + steady framing helps 1D barcodes."
  );
  setScanOpen(true);

  setTimeout(async () => {
    try {
      const videoEl = scanVideoRef.current;
      if (!videoEl) return;

      if (!zxingRef.current) zxingRef.current = new BrowserMultiFormatReader();
      const reader = zxingRef.current;

      const controls = await reader.decodeFromVideoDevice(undefined, videoEl, (result, err) => {
        if (result) {
          const text = normalizeVin(result.getText?.() ?? result.text ?? "");
          if (text) {
            stopVinScan();
            updateVehicle("vin", text);
            runVinDecode(text);
          }
        } else if (err && !(err instanceof NotFoundException)) {
          setVinErr(err?.message || "Scanner error");
        }
      });

      if (scanTimeoutRef.current) clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = setTimeout(() => {
        try { controls?.stop?.(); } catch {}
        setScanHint((h) => String(h || "") + "\n\n(Stopped after 30s — tap Scan again.)");
      }, 30000);
    } catch (e) {
      setVinErr(e?.message || "Could not access camera. Check Safari camera permission.");
    }
  }, 120);
}

useEffect(() => {
  return () => stopVinScan();
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);
  function updateMeta(key, val) {
    setReport((r) => ({ ...r, meta: { ...r.meta, [key]: val } }));
  }

  function updateSettings(key, val) {
    setReport((r) => ({ ...r, settings: { ...r.settings, [key]: val } }));
  }

  function updateItem(sectionId, itemId, patch) {
    setReport((r) => ({
      ...r,
      sections: r.sections.map((s) =>
        s.id !== sectionId
          ? s
          : {
              ...s,
              items: s.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
            }
      ),
    }));
  }

  function addPhoto(file, category = "General") {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setReport((r) => ({
        ...r,
        photos: [
          { id: uid(), dataUrl, caption: "", category },
          ...r.photos,
        ],
      }));
    };
    reader.readAsDataURL(file);
  }

  function onPickPhotos(files) {
    if (!files?.length) return;
    const arr = Array.from(files);
    for (const f of arr.slice(0, 8)) addPhoto(f);
  }

  function removePhoto(id) {
    setReport((r) => ({ ...r, photos: r.photos.filter((p) => p.id !== id) }));
  }

  function clearAll() {
    setReport(defaultReport());
  }

  function exportJson() {
    const filename = `vehicle-health-report_${title.replace(/\s+/g, "-").toLowerCase()}_${report.meta.reportId}.json`;
    downloadText(filename, JSON.stringify(report, null, 2), "application/json");
  }

  function importJson(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(String(reader.result || "{}"));
        if (!obj?.meta?.reportId) throw new Error("Invalid report");
        setReport(obj);
      } catch {
        alert("Could not import. Please choose a valid report JSON.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function openPrint() {
    setActiveTab("report");
    setTimeout(() => window.print(), 150);
  }

  async function shareQuick() {
    // Try to share an email-friendly summary and optional first photo.
    const draft = makeEmailDraft({ report, scores });

    // include first photo as a share file if possible
    let files = [];
    if (report.photos.length) {
      try {
        const p = report.photos[0];
        const blob = dataUrlToBlob(p.dataUrl);
        const ext = blob.type.includes("png") ? "png" : "jpg";
        const f = new File([blob], `photo_${title.replace(/\s+/g, "-").toLowerCase()}.${ext}`, { type: blob.type });
        files = [f];
      } catch {
        files = [];
      }
    }

    const ok = await shareReport({
      title: `Vehicle Report: ${title}`,
      text: draft.body,
      files,
    });
    if (!ok) {
      // fallback
      const url = safeMailto(report.meta.customerEmail, draft.subject, draft.body);
      window.location.href = url;
    }
  }

  async function createShareLink() {
    setShareErr("");
    setShareUrl("");
    setShareBusy(true);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Share failed (${res.status})`);
      if (!data?.shareUrl) throw new Error("Share failed (no URL returned)");
      setShareUrl(String(data.shareUrl));
    } catch (e) {
      setShareErr(e?.message || "Share failed");
    } finally {
      setShareBusy(false);
    }
  }

  async function copyShareUrl() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      window.prompt("Copy this link:", shareUrl);
    }
  }

  const issuesCount = useMemo(() => scores.bySection.reduce((a, s) => a + s.issues.length, 0), [scores]);

  return (
    <div className="min-h-screen bg-zinc-50">
      {/* VIN Scan Modal */}
{scanOpen ? (
  <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
    <div className="w-full max-w-xl rounded-3xl bg-white shadow-xl overflow-hidden">
      <div className="flex items-center justify-between p-4 border-b">
        <div>
          <p className="font-semibold">Scan VIN Barcode</p>
          <p className="text-xs text-muted-foreground">Allow camera access when prompted.</p>
        </div>
        <Button variant="ghost" size="icon" className="rounded-2xl" onClick={stopVinScan}>
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="p-4 space-y-3">
        <div className="rounded-2xl overflow-hidden border border-zinc-200 bg-black">
          <video ref={scanVideoRef} className="w-full h-[320px] object-cover" muted playsInline />
        </div>

        {scanHint ? (
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-sm whitespace-pre-wrap text-muted-foreground">
            {scanHint}
          </div>
        ) : null}

        {vinErr ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {vinErr}
          </div>
        ) : null}

        <div className="flex gap-2">
          <Button className="rounded-2xl" onClick={startVinScan}>
            <ScanLine className="h-4 w-4 mr-2" /> Scan again
          </Button>
          <Button variant="outline" className="rounded-2xl" onClick={stopVinScan}>
            Done
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          If the barcode won’t read: try moving closer/farther, improve lighting, and avoid glare. You can always type the VIN.
        </p>
      </div>
    </div>
  </div>
) : null}
      {/* Print view is hidden on screen, shown in print */}
      <ReportPrintView report={report} scores={scores} />

      <div className="mx-auto max-w-5xl p-4 sm:p-6 no-print">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Vehicle Health Worksheet</h1>
              <Badge className="rounded-full" variant="secondary">iPad-ready</Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Fill the worksheet → capture photos → generate a printable report → share or email.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={shareQuick} className="rounded-2xl">
              <Mail className="h-4 w-4 mr-2" /> Share/Email
            </Button>
            <Button variant="outline" onClick={openPrint} className="rounded-2xl">
              <Printer className="h-4 w-4 mr-2" /> Print / PDF
            </Button>
            <Button variant="outline" onClick={exportJson} className="rounded-2xl">
              <FileJson className="h-4 w-4 mr-2" /> Export JSON
            </Button>
            <Button variant="outline" onClick={createShareLink} className="rounded-2xl" disabled={shareBusy}>
              <Link2 className="h-4 w-4 mr-2" /> {shareBusy ? "Creating…" : "Create share link"}
            </Button>
            <label className="inline-flex">
              <input type="file" accept="application/json" className="hidden" onChange={importJson} />
              <Button variant="outline" className="rounded-2xl" asChild>
                <span>
                  <Download className="h-4 w-4 mr-2" /> Import JSON
                </span>
              </Button>
            </label>
            <Button variant="destructive" onClick={clearAll} className="rounded-2xl">
              <Trash2 className="h-4 w-4 mr-2" /> New Report
            </Button>
          </div>
        </div>

        {(shareUrl || shareErr) ? (
          <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">Share Link Backup</p>
                <p className="text-xs text-muted-foreground">Creates an unlisted, view-only report page you can send to a customer.</p>
                {shareErr ? (
                  <p className="mt-2 text-sm text-red-700">{shareErr}</p>
                ) : shareUrl ? (
                  <p className="mt-2 text-sm break-all">{shareUrl}</p>
                ) : null}
              </div>
              {shareUrl ? (
                <div className="flex gap-2">
                  <Button variant="outline" className="rounded-2xl" onClick={copyShareUrl}>
                    <Copy className="h-4 w-4 mr-2" /> Copy
                  </Button>
                  <Button className="rounded-2xl" onClick={() => window.open(shareUrl, "_blank")}>Open</Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="rounded-2xl shadow-sm lg:col-span-2">
            <CardContent className="p-4 sm:p-6">
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="grid w-full grid-cols-4 rounded-2xl">
                  <TabsTrigger value="worksheet" className="rounded-2xl">Worksheet</TabsTrigger>
                  <TabsTrigger value="photos" className="rounded-2xl">Photos</TabsTrigger>
                  <TabsTrigger value="summary" className="rounded-2xl">Summary</TabsTrigger>
                  <TabsTrigger value="report" className="rounded-2xl">Report</TabsTrigger>
                </TabsList>

                <TabsContent value="worksheet" className="mt-4 space-y-6">
                  <Card className="rounded-2xl border-zinc-200">
                    <CardContent className="p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold">Vehicle Identity</p>
                          <p className="text-xs text-muted-foreground">Start here. This prints at the top of the report.</p>
                        </div>
                        <Badge variant="secondary" className="rounded-full">Report ID: {report.meta.reportId}</Badge>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="VIN" hint="Scan or paste">
  <div className="space-y-2">
    <div className="flex flex-col sm:flex-row gap-2">
      <Input
        value={report.vehicle.vin}
        onChange={(e) => updateVehicle("vin", e.target.value)}
        placeholder="e.g., 1HGCM82633A123456"
        autoCapitalize="characters"
      />
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="rounded-2xl" onClick={startVinScan}>
          <ScanLine className="h-4 w-4 mr-2" /> Scan
        </Button>
        <Button type="button" className="rounded-2xl" onClick={() => runVinDecode(report.vehicle.vin)} disabled={vinBusy}>
          {vinBusy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Wand2 className="h-4 w-4 mr-2" />}
          Decode
        </Button>
      </div>
    </div>

    {(vinMsg || vinErr) ? (
      <div className={"rounded-2xl border px-3 py-2 text-sm " + (vinErr ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
        {vinErr || vinMsg}
      </div>
    ) : null}

    <p className="text-xs text-muted-foreground">
      Decode uses NHTSA vPIC and will auto-fill year/make/model/trim/engine/trans/drive when available.
    </p>
  </div>
</Field>
                        <Field label="Odometer"><Input value={report.vehicle.mileage} onChange={(e) => updateVehicle("mileage", e.target.value)} placeholder="e.g., 124,300 mi" /></Field>
                        <Field label="Year"><Input value={report.vehicle.year} onChange={(e) => updateVehicle("year", e.target.value)} placeholder="e.g., 2016" /></Field>
                        <Field label="Make"><Input value={report.vehicle.make} onChange={(e) => updateVehicle("make", e.target.value)} placeholder="e.g., Toyota" /></Field>
                        <Field label="Model"><Input value={report.vehicle.model} onChange={(e) => updateVehicle("model", e.target.value)} placeholder="e.g., Camry" /></Field>
                        <Field label="Trim"><Input value={report.vehicle.trim} onChange={(e) => updateVehicle("trim", e.target.value)} placeholder="e.g., XLE" /></Field>
                        <Field label="Engine / Drivetrain"><Input value={report.vehicle.engine} onChange={(e) => updateVehicle("engine", e.target.value)} placeholder="e.g., 2.5L I4" /></Field>
                        <Field label="Transmission"><Input value={report.vehicle.trans} onChange={(e) => updateVehicle("trans", e.target.value)} placeholder="e.g., 6-speed auto" /></Field>
                        <Field label="Drive Type">
                          <Select value={report.vehicle.awd} onValueChange={(v) => updateVehicle("awd", v)}>
                            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                            <SelectContent>
                              {["FWD","RWD","AWD","4WD","Other"].map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Plate / Stock #"><Input value={report.vehicle.plate} onChange={(e) => updateVehicle("plate", e.target.value)} placeholder="Optional" /></Field>
                      </div>

                      <Separator />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Inspector"><Input value={report.meta.inspector} onChange={(e) => updateMeta("inspector", e.target.value)} placeholder="Your name" /></Field>
                        <Field label="Location"><Input value={report.meta.location} onChange={(e) => updateMeta("location", e.target.value)} placeholder="City / shop" /></Field>
                        <Field label="Customer name"><Input value={report.meta.customerName} onChange={(e) => updateMeta("customerName", e.target.value)} placeholder="Optional" /></Field>
                        <Field label="Customer email"><Input value={report.meta.customerEmail} onChange={(e) => updateMeta("customerEmail", e.target.value)} placeholder="Optional" /></Field>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="flex items-center justify-between">
                    <p className="font-semibold">Inspection Sections</p>
                    <div className="flex items-center gap-2 text-sm">
                      {issuesCount ? (
                        <span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> {issuesCount} flagged</span>
                      ) : (
                        <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> No flags</span>
                      )}
                      <Badge variant="secondary" className={`rounded-full ${scoreLabel(scores.overall).tone}`}>{scores.overall}/100 • {scoreLabel(scores.overall).text}</Badge>
                    </div>
                  </div>

                  {report.sections.map((sec) => (
                    <Card key={sec.id} className="rounded-2xl border-zinc-200">
                      <CardContent className="p-4 sm:p-5">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <p className="font-semibold">{sec.title}</p>
                            <p className="text-xs text-muted-foreground">Weight {sec.weight}% • Flag threshold ≤ {report.settings.issueThreshold}/{report.settings.ratingScale}</p>
                          </div>
                          <Badge variant="secondary" className={`rounded-full ${scoreLabel(scores.bySection.find((s) => s.id === sec.id)?.score ?? 0).tone}`}>
                            {scores.bySection.find((s) => s.id === sec.id)?.score ?? 0}/100
                          </Badge>
                        </div>

                        <div className="mt-4 space-y-5">
                          {sec.items.map((it) => {
                            const isIssue = it.type === "rating"
                              ? Number(it.value) <= report.settings.issueThreshold
                              : it.type === "tri"
                                ? it.value === "issue"
                                : false;

                            return (
                              <div key={it.id} className="rounded-2xl border border-zinc-200 bg-white p-4">
                                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="font-medium leading-tight">{it.label}</p>
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                      {it.type === "rating" ? (
                                        <Rating value={it.value} onChange={(v) => updateItem(sec.id, it.id, { value: v })} max={report.settings.ratingScale} />
                                      ) : it.type === "tri" ? (
                                        <Tri value={it.value} onChange={(v) => updateItem(sec.id, it.id, { value: v })} />
                                      ) : (
                                        <Input value={it.value} onChange={(e) => updateItem(sec.id, it.id, { value: e.target.value })} placeholder="Enter value" />
                                      )}

                                      <Badge variant="secondary" className={`rounded-full ${isIssue ? "bg-red-100 text-red-800" : "bg-zinc-100 text-zinc-700"}`}>
                                        {isIssue ? "Flagged" : "OK"}
                                      </Badge>
                                    </div>
                                  </div>

                                  {(it.type === "rating" || it.type === "tri") ? (
                                    <div className="flex items-center gap-2">
                                      <Label className="text-xs text-muted-foreground">Severity</Label>
                                      <Select value={String(it.severity ?? 1)} onValueChange={(v) => updateItem(sec.id, it.id, { severity: Number(v) })}>
                                        <SelectTrigger className="w-[120px]"><SelectValue placeholder="1" /></SelectTrigger>
                                        <SelectContent>
                                          {[1,2,3,4,5].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  ) : null}
                                </div>

                                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <Field label="Notes" hint="What you observed">
                                    <Textarea
                                      value={it.notes}
                                      onChange={(e) => updateItem(sec.id, it.id, { notes: e.target.value })}
                                      placeholder="Noise, leak location, test results, etc."
                                      className="min-h-[88px]"
                                    />
                                  </Field>
                                  <div className="space-y-2">
                                    <Label className="text-sm">Quick add to Priority Findings</Label>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="rounded-2xl w-full"
                                      onClick={() => {
                                        const entry = `${sec.title}: ${it.label}${it.notes ? ` — ${it.notes}` : ""}`;
                                        setReport((r) => ({
                                          ...r,
                                          summary: {
                                            ...r.summary,
                                            priorityFindings: Array.from(new Set([entry, ...(r.summary.priorityFindings || [])])).slice(0, 20),
                                          },
                                        }));
                                      }}
                                    >
                                      <Wand2 className="h-4 w-4 mr-2" /> Add finding
                                    </Button>
                                    <p className="text-xs text-muted-foreground">Taps once, keeps duplicates out.</p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </TabsContent>

                <TabsContent value="photos" className="mt-4 space-y-4">
                  <Card className="rounded-2xl border-zinc-200">
                    <CardContent className="p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <p className="font-semibold">Photos</p>
                          <p className="text-xs text-muted-foreground">Use iPad camera or upload from Photos. Add captions for the report.</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              onPickPhotos(e.target.files);
                              e.target.value = "";
                            }}
                          />
                          <Button className="rounded-2xl" onClick={() => fileInputRef.current?.click()}>
                            <Camera className="h-4 w-4 mr-2" /> Add photos
                          </Button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white p-3">
                        <div className="space-y-1">
                          <p className="text-sm font-medium">Include photos in printed report</p>
                          <p className="text-xs text-muted-foreground">Limits to first 12 photos for printing.</p>
                        </div>
                        <Switch checked={report.settings.includePhotosInReport} onCheckedChange={(v) => updateSettings("includePhotosInReport", Boolean(v))} />
                      </div>

                      {report.photos.length ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {report.photos.map((p) => (
                            <div key={p.id} className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
                              <img src={p.dataUrl} alt={p.caption || "Vehicle photo"} className="w-full h-56 object-cover" />
                              <div className="p-3 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <Badge variant="secondary" className={`rounded-full ${chipTone(p.category ? "na" : "na")}`}>{p.category || "General"}</Badge>
                                  <Button variant="ghost" size="icon" onClick={() => removePhoto(p.id)} className="rounded-2xl">
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <Select
                                    value={p.category || "General"}
                                    onValueChange={(v) => {
                                      setReport((r) => ({
                                        ...r,
                                        photos: r.photos.map((x) => (x.id === p.id ? { ...x, category: v } : x)),
                                      }));
                                    }}
                                  >
                                    <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
                                    <SelectContent>
                                      {["General","Exterior","Interior","Underhood","Underbody","Tires/Brakes","Diagnostics","Damage"].map((x) => (
                                        <SelectItem key={x} value={x}>{x}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Input
                                    value={p.caption}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setReport((r) => ({
                                        ...r,
                                        photos: r.photos.map((x) => (x.id === p.id ? { ...x, caption: val } : x)),
                                      }));
                                    }}
                                    placeholder="Caption (e.g., LF strut leak)"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center">
                          <p className="font-medium">No photos yet</p>
                          <p className="text-sm text-muted-foreground mt-1">Tap “Add photos” to capture from the iPad camera.</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="summary" className="mt-4 space-y-4">
                  <Card className="rounded-2xl border-zinc-200">
                    <CardContent className="p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold">Inspector Summary</p>
                          <p className="text-xs text-muted-foreground">This is what people read first.</p>
                        </div>
                        <Badge variant="secondary" className={`rounded-full ${scoreLabel(scores.overall).tone}`}>{scores.overall}/100</Badge>
                      </div>

                      <Field label="Overall notes">
                        <Textarea
                          value={report.summary.overallNotes}
                          onChange={(e) => setReport((r) => ({ ...r, summary: { ...r.summary, overallNotes: e.target.value } }))}
                          className="min-h-[120px]"
                          placeholder="Overall condition, driving impressions, what stands out, etc."
                        />
                      </Field>

                      <Field label="Priority findings" hint="Most important items">
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            {report.summary.priorityFindings?.length ? (
                              report.summary.priorityFindings.map((t, idx) => (
                                <div key={idx} className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-2">
                                  <span className="text-sm">{t}</span>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="rounded-full"
                                    onClick={() => {
                                      setReport((r) => ({
                                        ...r,
                                        summary: {
                                          ...r.summary,
                                          priorityFindings: r.summary.priorityFindings.filter((_, i) => i !== idx),
                                        },
                                      }));
                                    }}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              ))
                            ) : (
                              <p className="text-sm text-muted-foreground">No findings added yet. Use “Add finding” buttons in the worksheet.</p>
                            )}
                          </div>
                          {report.summary.priorityFindings?.length ? (
                            <Button
                              variant="outline"
                              className="rounded-2xl"
                              onClick={() => setReport((r) => ({ ...r, summary: { ...r.summary, priorityFindings: [] } }))}
                            >
                              <Trash2 className="h-4 w-4 mr-2" /> Clear findings
                            </Button>
                          ) : null}
                        </div>
                      </Field>

                      <Field label="Recommended actions">
                        <Textarea
                          value={report.summary.recommendedActions}
                          onChange={(e) => setReport((r) => ({ ...r, summary: { ...r.summary, recommendedActions: e.target.value } }))}
                          className="min-h-[120px]"
                          placeholder="Repairs, further diagnostics, maintenance, negotiations, etc."
                        />
                      </Field>
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl border-zinc-200">
                    <CardContent className="p-4 sm:p-5 space-y-4">
                      <p className="font-semibold">Scoring Settings</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Rating scale">
                          <Select value={String(report.settings.ratingScale)} onValueChange={(v) => updateSettings("ratingScale", Number(v))}>
                            <SelectTrigger><SelectValue placeholder="5" /></SelectTrigger>
                            <SelectContent>
                              {[5, 4, 3].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Flag threshold" hint="≤ this rating">
                          <Select value={String(report.settings.issueThreshold)} onValueChange={(v) => updateSettings("issueThreshold", Number(v))}>
                            <SelectTrigger><SelectValue placeholder="2" /></SelectTrigger>
                            <SelectContent>
                              {[1,2,3].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </Field>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Tip: Set scale to 5 and flag threshold to 2 to match “good/ok/bad” style inspections.
                      </p>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="report" className="mt-4 space-y-4">
                  <Card className="rounded-2xl border-zinc-200">
                    <CardContent className="p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <p className="font-semibold">Report Preview</p>
                          <p className="text-xs text-muted-foreground">Use Print/PDF to generate a shareable report with your iPad.</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button onClick={openPrint} className="rounded-2xl"><Printer className="h-4 w-4 mr-2" /> Print / Save PDF</Button>
                          <Button variant="outline" onClick={shareQuick} className="rounded-2xl"><Mail className="h-4 w-4 mr-2" /> Share summary</Button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div>
                            <p className="text-lg font-semibold">{title} — Vehicle Health Report</p>
                            <p className="text-xs text-muted-foreground">Created {formatDate(report.meta.createdAt)} • Report ID {report.meta.reportId}</p>
                          </div>
                          <Badge variant="secondary" className={`rounded-full ${scoreLabel(scores.overall).tone}`}>{scores.overall}/100 • {scoreLabel(scores.overall).text}</Badge>
                        </div>

                        <Separator className="my-4" />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <p className="text-sm font-medium">Vehicle</p>
                            <p className="text-sm text-muted-foreground">VIN: {report.vehicle.vin || "—"}</p>
                            <p className="text-sm text-muted-foreground">Odometer: {report.vehicle.mileage || "—"}</p>
                            <p className="text-sm text-muted-foreground">Engine/Drivetrain: {report.vehicle.engine || "—"}</p>
                            <p className="text-sm text-muted-foreground">Transmission: {report.vehicle.trans || "—"}</p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-sm font-medium">Inspector</p>
                            <p className="text-sm text-muted-foreground">{report.meta.inspector || "—"}</p>
                            <p className="text-sm text-muted-foreground">{report.meta.location || "—"}</p>
                            <p className="text-sm text-muted-foreground">Customer: {report.meta.customerName || "—"}</p>
                            <p className="text-sm text-muted-foreground">Email: {report.meta.customerEmail || "—"}</p>
                          </div>
                        </div>

                        <Separator className="my-4" />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <p className="text-sm font-medium">Section Scores</p>
                            <div className="mt-2 space-y-2">
                              {scores.bySection.map((s) => (
                                <div key={s.id} className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                                  <span className="text-sm">{s.title}</span>
                                  <Badge variant="secondary" className={`rounded-full ${scoreLabel(s.score).tone}`}>{s.score}/100</Badge>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div>
                            <p className="text-sm font-medium">Priority Findings (auto + manual)</p>
                            <div className="mt-2 space-y-2">
                              {(
                                report.summary.priorityFindings?.slice(0, 8) ||
                                scores.bySection
                                  .flatMap((s) => s.issues.map((it) => `${s.title}: ${it.label}${it.notes ? ` — ${it.notes}` : ""}`))
                                  .slice(0, 8)
                              ).map((t, idx) => (
                                <div key={idx} className="rounded-2xl border border-zinc-200 bg-white px-3 py-2">
                                  <p className="text-sm">{t}</p>
                                </div>
                              ))}
                              {!issuesCount && !(report.summary.priorityFindings?.length) ? (
                                <p className="text-sm text-muted-foreground">No issues flagged.</p>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <Separator className="my-4" />

                        <div className="space-y-3">
                          <div>
                            <p className="text-sm font-medium">Inspector Summary</p>
                            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{report.summary.overallNotes || "—"}</p>
                          </div>
                          <div>
                            <p className="text-sm font-medium">Recommended Actions</p>
                            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{report.summary.recommendedActions || "—"}</p>
                          </div>
                        </div>

                        {report.photos.length ? (
                          <>
                            <Separator className="my-4" />
                            <p className="text-sm font-medium">Photos</p>
                            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {report.photos.slice(0, 4).map((p) => (
                                <div key={p.id} className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
                                  <img src={p.dataUrl} alt={p.caption || "Vehicle photo"} className="w-full h-40 object-cover" />
                                  <div className="p-3">
                                    <p className="text-xs text-muted-foreground">{p.category ? `[${p.category}] ` : ""}{p.caption || ""}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                            {report.photos.length > 4 ? (
                              <p className="text-xs text-muted-foreground mt-2">Preview shows 4. Print report can include up to 12.</p>
                            ) : null}
                          </>
                        ) : null}
                      </div>

                      <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                        <p className="text-sm font-medium">Best iPad workflow</p>
                        <ol className="mt-2 list-decimal pl-5 text-sm text-muted-foreground space-y-1">
                          <li>Open this app in Safari → Share → <strong>Add to Home Screen</strong>.</li>
                          <li>Fill worksheet, take photos, add findings.</li>
                          <li>Tap <strong>Print / PDF</strong> → choose <strong>Save to Files</strong> (creates a PDF).</li>
                          <li>Tap <strong>Share/Email</strong> to draft an email, then attach the PDF if needed.</li>
                        </ol>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <p className="font-semibold">Health Snapshot</p>
                <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                  <p className="text-sm text-muted-foreground">Overall</p>
                  <p className="text-3xl font-bold mt-1">{scores.overall}<span className="text-base font-semibold text-muted-foreground">/100</span></p>
                  <Badge className={`mt-2 rounded-full ${scoreLabel(scores.overall).tone}`} variant="secondary">
                    {scoreLabel(scores.overall).text}
                  </Badge>
                  <p className="mt-3 text-sm text-muted-foreground">Flagged items: <strong className="text-zinc-900">{issuesCount}</strong></p>
                </div>

                <Separator />

                <div className="space-y-2">
                  <p className="text-sm font-medium">Quick Controls</p>
                  <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white p-3">
                    <div>
                      <p className="text-sm font-medium">Auto-save</p>
                      <p className="text-xs text-muted-foreground">Stored on this device (localStorage).</p>
                    </div>
                    <Badge variant="secondary" className="rounded-full">On</Badge>
                  </div>

                  <div className="rounded-2xl border border-zinc-200 bg-white p-3">
                    <p className="text-sm font-medium">Storage note</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Photos are saved in the report JSON and on-device storage. For long inspections with many photos,
                      use <strong>Export JSON</strong> periodically.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <p className="font-semibold">Email Draft</p>
                <p className="text-sm text-muted-foreground">Creates an email with summary + scores. Attach PDF manually.</p>
                <Button
                  variant="outline"
                  className="rounded-2xl w-full"
                  onClick={() => {
                    const draft = makeEmailDraft({ report, scores });
                    const url = safeMailto(report.meta.customerEmail, draft.subject, draft.body);
                    window.location.href = url;
                  }}
                >
                  <Mail className="h-4 w-4 mr-2" /> Draft email
                </Button>
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-sm">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <p className="font-semibold">Save a copy</p>
                <p className="text-sm text-muted-foreground">Export a JSON backup you can re-import later.</p>
                <Button variant="outline" className="rounded-2xl w-full" onClick={exportJson}>
                  <Save className="h-4 w-4 mr-2" /> Export backup
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}


export default function Placeholder() {
  return (
    <div style={{padding:40,fontFamily:'sans-serif'}}>
      <h1>Paste your Canvas code into app/page.jsx</h1>
      <p>This scaffold is deploy-ready for Vercel.</p>
    </div>
  );
}

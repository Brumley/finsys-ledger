import { useEffect, useState, useRef } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { FileText, Eye, Trash2, UploadCloud, Download } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalendarIcon } from "lucide-react";

// Add at the top of file (utility for Czech date format)
function formatCzDate(dateStr: string) {
  if (!dateStr) return '';
  // Handles YYYY-MM-DD only
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  // Fallback for already formatted or empty
  return dateStr;
}

const CZK_CAMPAIGNS = [
  "LuckyBet", "GrandWin", "Betano", "Star Casino", "Tokyo", "Magic Planet", "Allwyn", "Synot Tip"
];
const EUR_CAMPAIGNS = [
  "GameWorldBet", "EuroGold", "Go4Games", "MerkurXtip", "RebuyStars"
];

function parseCampaignsFromText(text: string) {
  const campaignsFound = [];
  const amounts: Record<string, number> = {};
  CZK_CAMPAIGNS.concat(EUR_CAMPAIGNS).forEach(campaign => {
    const regex = new RegExp(`\\b${campaign}\\b`, "gi");
    if (regex.test(text)) {
      campaignsFound.push(campaign);
      const amountRegex = new RegExp(`${campaign}[\\s:]*([0-9,.]+)`, "i");
      const match = text.match(amountRegex);
      if (match && match[1]) {
        amounts[campaign] = parseFloat(match[1].replace(/,/g, ""));
      }
    }
  });
  return { campaignsFound, amounts };
}

async function fetchContactByUsername(username: string) {
  console.log(`Looking up contact for username: "${username}"`);
  const { data, error } = await supabase
    .from("contacts")
    .select("*, language, vatTariff, companyName, street, city, payoutData")
    .eq("username", username)
    .single();
  if (error) {
    console.error(`Contact not found for username: ${username}`, error);
    return null;
  }

  console.log(`Found contact:`, data);

  // Map to expected field names for compatibility
  const mappedContact = {
    ...data,
    company_name: data.companyName,
    vat_tariff: data.vatTariff || 'tax', // Default fallback to tax
    language: data.language || 'CZ', // Default fallback to CZ
    payout_data: data.payoutData
  };

  console.log(`Mapped contact:`, mappedContact);
  return mappedContact;
}

// Add helper function to sum duplicate campaigns
function sumDuplicateCampaigns(campaigns: Array<{name: string, amount: number}>): Array<{name: string, amount: number}> {
  const summed: Record<string, number> = {};
  campaigns.forEach(c => {
    summed[c.name] = (summed[c.name] || 0) + c.amount;
  });
  return Object.entries(summed).map(([name, amount]) => ({ name, amount }));
}
async function analyzeScreenshotWithEdgeFunction(imageUrl: string): Promise<{campaigns: Array<{name: string, amount: number}>}> {
  try {
    const { data, error } = await supabase.functions.invoke('analyze-screenshot', {
      body: { imageUrl }
    });

    if (error) throw error;

    if (data.success) {
      // Sum duplicate campaigns before returning
      const summedCampaigns = sumDuplicateCampaigns(data.campaigns);
      return { campaigns: summedCampaigns };
    } else {
      console.error('Edge function error:', data.error);
      return { campaigns: [] };
    }
  } catch (e) {
    console.error('Failed to analyze screenshot:', e);
    return { campaigns: [] };
  }
}

// Add helper functions for template selection and invoice generation
async function fetchHtmlTemplate(language: string, vatTariff: string, currency: string) {
  // Correct naming pattern: language-currency-vatTariff.html
  // Examples: CZ-CZK-reverse.html, CZ-EUR-reverse.html, ENG-EUR-tax.html
  const templateName = `${language}-${currency.toUpperCase()}-${vatTariff}.html`;
  console.log(`Looking for template: ${templateName}`);

  try {
    // Fetch template from storage bucket
    const { data, error } = await supabase.storage
      .from('templates')
      .download(templateName);

    if (error) {
      console.error(`Template not found in storage: ${templateName}`, error);
      return null;
    }

    // Convert blob to text
    let htmlContent = await data.text();
    console.log(`Found template: ${templateName}`);

    // Log which template is being used and a snippet of its content
    console.log("[INVOICE] Selected template filename:", templateName);
    console.log("[INVOICE] Raw template content (start):", htmlContent?.slice(0, 600));
    // Prep supabase assets for logo and css
    htmlContent = prepSupabaseAssets(htmlContent);

    return { html_content: htmlContent, templateFileName: templateName };
  } catch (error) {
    console.error(`Error fetching template ${templateName}:`, error);
    return null;
  }
}

function determineCurrency(campaigns: Array<{name: string, amount: number}>) {
  const hasCzk = campaigns.some(c => CZK_CAMPAIGNS.includes(c.name));
  const hasEur = campaigns.some(c => EUR_CAMPAIGNS.includes(c.name));

  if (hasCzk && hasEur) {
    // Split into separate invoices by currency
    const czkCampaigns = campaigns.filter(c => CZK_CAMPAIGNS.includes(c.name));
    const eurCampaigns = campaigns.filter(c => EUR_CAMPAIGNS.includes(c.name));
    return { 
      needsSplit: true, 
      czk: czkCampaigns.map(c => ({...c, amount: c.amount * 25})), // Convert EUR to CZK
      eur: eurCampaigns 
    };
  } else if (hasCzk) {
    return { 
      needsSplit: false, 
      currency: 'czk', 
      campaigns: campaigns.map(c => ({...c, amount: c.amount * 25})) 
    };
  } else {
    return { 
      needsSplit: false, 
      currency: 'eur', 
      campaigns 
    };
  }
}

// Add before fillHtmlTemplate(...)
function translateMonthToEnglish(mesic: string) {
  // Map Czech month names & numerals to English
  const czToEnMonths = {
    'leden': 'January',   'únor': 'February',   'unor': 'February', 'březen': 'March',     'brezen': 'March',
    'duben': 'April',     'květen': 'May',      'kveten': 'May',    'červen': 'June',      'cerven': 'June',
    'červenec': 'July',   'cervenec': 'July',   'srpen': 'August',  'září': 'September',   'zari': 'September',
    'říjen': 'October',   'rijen': 'October',   'listopad': 'November',   'prosinec': 'December'
  };
  let norm = mesic.toLowerCase().replace(/[.]/g, '').trim();
  let en = czToEnMonths[norm];
  if (en) return en;
  // Try splitting "05/2024" or "05 2024"
  const m = mesic.match(/^(\d{1,2})[\s/.-]+(\d{2,4})$/);
  if (m) {
    const monthIndex = parseInt(m[1], 10) - 1;
    const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    const name = monthIndex >= 0 && monthIndex < 12 ? months[monthIndex] : m[1];
    return name + ' ' + m[2];
  }
  return mesic; // Fallback: original
}
function fillHtmlTemplate(htmlContent: string, formData: any, contact: any, campaigns: Array<{name: string, amount: number}>, invoiceNumber: string, templateFileName?: string) {
  let filled = htmlContent;

  // Log template filename before replacements
  if (templateFileName) {
    console.log("[INVOICE] Selected template filename:", templateFileName);
  }

  // Supabase public asset URLs
  const logoUrl = supabase.storage.from('templates').getPublicUrl('amlogo.png').data.publicUrl;
  const cssUrl = supabase.storage.from('templates').getPublicUrl('style.css').data.publicUrl;

  // Replace assets
  filled = filled.replace(/(src|href)=["'][^"'>]*amlogo\.png["']/gi, `$1="${logoUrl}"`);
  filled = filled.replace(/(src|href)=["'][^"'>]*style\.css["']/gi, `$1="${cssUrl}"`);

  // Replace form fields (date fields formatted as DD.MM.YYYY)
  filled = filled.replace(/{{invoice_number}}/g, invoiceNumber);
  filled = filled.replace(/{{datum_vystaveni}}/g, formatCzDate(formData.datumVystaveni));
  filled = filled.replace(/{{datum_splatnosti}}/g, formatCzDate(formData.datumSplatnosti));
  filled = filled.replace(/{{duzp}}/g, formatCzDate(formData.duzp));
  // Pick value for mesic_vyuctovani (ENG templates translate)
  let mesicVal = formData.mesicVycuctovani;
  if ((templateFileName || '').toUpperCase().startsWith('ENG-')) {
    mesicVal = translateMonthToEnglish(mesicVal || '');
  }
  filled = filled.replace(/{{mesic_vyuctovani}}/g, mesicVal);

  // Add exchange rate replacement
  filled = filled.replace(/{{exchange_rate}}/g, formData.menovyKurz || '');

  // Contact info (ensure all contacts fields are mapped)
  filled = filled.replace(/{{company_name}}/g, contact.companyName || contact.company_name || '');
  filled = filled.replace(/{{street}}/g, contact.street || '');
  filled = filled.replace(/{{city}}/g, contact.city || '');
  filled = filled.replace(/{{country}}/g, contact.country || '');
  filled = filled.replace(/{{zipcode}}/g, contact.zipcode || contact.zipCode || contact.ZIP_code || '');
  filled = filled.replace(/{{company_Id}}/g, contact.companyid || contact.companyId || contact.company_Id || '');
  filled = filled.replace(/{{vat_Id}}/g, contact.vatid || contact.vatId || contact.vat_Id || '');

  filled = filled.replace(/{{payout_data}}/g, contact.payout_data || '');
  filled = filled.replace(/{{payout_data_eur}}/g, contact.payoutDataEur || '');
  filled = filled.replace(/{{tax_id}}/g, contact.tax_id || '');
  filled = filled.replace(/{{vat_id}}/g, contact.vatId || '');

  // --- Bulletproof block replacement: replace the block between the first and last campaign row ---
  // Find all campaign row matches (start/end indices)
  let campaignRowMatches = [];
  let regex = /<tr[^>]*>[\s\S]*?{{campaign_name}}[\s\S]*?{{campaign_amount}}[\s\S]*?<\/tr>/gi;
  let m;
  while ((m = regex.exec(filled)) !== null) {
    campaignRowMatches.push({ start: m.index, end: regex.lastIndex, template: m[0] });
  }
  if (campaignRowMatches.length > 0) {
    // The block is from the start of the first row to the end of the last
    const blockStart = campaignRowMatches[0].start;
    const blockEnd = campaignRowMatches[campaignRowMatches.length - 1].end;
    const rowTemplates = campaignRowMatches.map(r => r.template);
    const templateRowCount = rowTemplates.length;
    const year = (formData.datumVystaveni || '').slice(0,4);
    let campaignRows = '';
    for (let i = 0; i < campaigns.length; i++) {
      let rowTemplate = rowTemplates[Math.min(i, templateRowCount-1)] || '';
      let row = rowTemplate.replace(/{{campaign_name}}/g, campaigns[i].name || '');
      row = row.replace(/{{campaign_amount}}/g, campaigns[i].amount?.toLocaleString('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}));
      row = row.replace(/{{mesic_vyuctovani}}/g, formData.mesicVycuctovani || '');
      row = row.replace(/2025/g, year);
      campaignRows += row;
    }
    // Replace the block precisely
    filled = filled.slice(0, blockStart) + campaignRows + filled.slice(blockEnd);
  }

  // Totals
  const total = campaigns.reduce((sum, c) => sum + c.amount, 0);
  filled = filled.replace(/{{total_amount}}/g, total.toLocaleString('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}));

  // Tax support: DPH (21%) and grand amount
  const dphAmount = total * 0.21;
  const grandAmount = total * 1.21;
  filled = filled.replace(/{{dph_amount}}/g, dphAmount.toLocaleString('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}));
  filled = filled.replace(/{{grand_amount}}/g, grandAmount.toLocaleString('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}));

  // New CZK calculated placeholders using exchange rate
  const exchangeRate = parseFloat(formData.menovyKurz) || 1;
  const totalAmountCZK = total * exchangeRate;
  const dphAmountCZK = dphAmount * exchangeRate;

  filled = filled.replace(/{{total_amount_CZK}}/g, totalAmountCZK.toLocaleString('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}));
  filled = filled.replace(/{{dph_amount_czk}}/g, dphAmountCZK.toLocaleString('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}));

  // Log filled output HTML snippet after replacements
  console.log("[INVOICE] Filled output HTML (start):", filled?.slice(0, 600));

  return filled;
}

function cleanHtmlForPdf(html: string): string {
  let cleaned = html;

  // Remove all <script> tags
  cleaned = cleaned.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');

  // Ensure <meta charset="utf-8"> is present in <head>
  if (!/<meta charset=["']utf-8["']/i.test(cleaned)) {
    cleaned = cleaned.replace(/<head>/i, '<head>\n<meta charset="utf-8">');
  }

  // Remove ALL style.css links not from Supabase
  cleaned = cleaned.replace(
    /<link[^>]*rel=["']stylesheet["'][^>]*href=["'](?!https:\/\/apbzosbhkbbxnwsfchuc\.supabase\.co\/storage\/v1\/object\/public\/templates\/style\.css)[^"']*style\.css[^>]*>/gi,
    ''
  );

  // If the correct Supabase CSS is not present, inject it just before </head>
  if (!/https:\/\/apbzosbhkbbxnwsfchuc\.supabase\.co\/storage\/v1\/object\/public\/templates\/style\.css/i.test(cleaned)) {
    cleaned = cleaned.replace(
      /<\/head>/i,
      `<link rel="stylesheet" href="https://apbzosbhkbbxnwsfchuc.supabase.co/storage/v1/object/public/templates/style.css">\n<\/head>`
    );
  }

  return cleaned;
}

// Add at top:
// const CLOUDCONVERT_API_KEY = import.meta.env['Cloud convert'];
const CLOUDCONVERT_API_KEY = import.meta.env.VITE_CLOUDCONVERT_API_KEY;

// Added per new draft:
console.log('CloudConvert Key Starts With:', typeof CLOUDCONVERT_API_KEY, CLOUDCONVERT_API_KEY?.slice(0, 5));
if (!CLOUDCONVERT_API_KEY) {
  console.warn('[CloudConvert] API KEY MISSING: Check env var VITE_CLOUDCONVERT_API_KEY!');
}

async function generatePdfWithCloudConvert(htmlContent: string): Promise<Blob> {
  try {
    console.log('[CloudConvert] API Key present:', !!CLOUDCONVERT_API_KEY);
    console.log('[CloudConvert] Creating job...');
    // 1. Initiate a CloudConvert job for HTML -> PDF
    const jobRes = await fetch('https://api.cloudconvert.com/v2/jobs', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CLOUDCONVERT_API_KEY}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        tasks: {
          'import-html': {
            operation: 'import/base64',
            file: btoa(unescape(encodeURIComponent(htmlContent))),
            filename: 'invoice.html',
            headers: { 'Content-Type': 'text/html' }
          },
          'convert-to-pdf': {
            operation: 'convert',
            input: [ 'import-html' ],
            output_format: 'pdf'
          },
          'export-pdf': {
            operation: 'export/url',
            input: [ 'convert-to-pdf' ]
          }
        }
      })
    });
    const jobData = await jobRes.json();
    console.log('[CloudConvert] Job creation response:', jobData);
    const jobId = jobData.data.id;
    // 2. Poll for completion
    for (let i = 0; i < 30; i++) {
      await new Promise(res => setTimeout(res, 2000));
      const pollRes = await fetch(`https://api.cloudconvert.com/v2/jobs/${jobId}`, {
        headers: { 'Authorization': `Bearer ${CLOUDCONVERT_API_KEY}` }
      });
      const pollData = await pollRes.json();
      console.log('[CloudConvert] Poll result:', pollData);
      const exportTask = (pollData.data.tasks || []).find((t: any) => t.name === 'export-pdf');
      if (exportTask && exportTask.status === 'finished') {
        const fileUrl = exportTask.result.files[0].url;
        const pdfBlob = await fetch(fileUrl).then(r => r.blob());
        return pdfBlob;
      }
    }
    console.error('[CloudConvert] PDF generation timed out! PollData:', pollData);
    throw new Error('CloudConvert PDF generation timed out.');
  } catch (error) {
    console.error('CloudConvert error detail:', error);
    throw error;
  }
}

// Replace inside generatePdfFromHtml:
async function generatePdfFromHtml(htmlContent: string, filename: string) {
  try {
    let htmlToUse = prepSupabaseAssets(htmlContent);
    htmlToUse = cleanHtmlForPdf(htmlToUse);
    // Save HTML
    const htmlBlob = new Blob([htmlToUse], { type: 'text/html' });
    const { error: htmlError } = await supabase.storage.from('invoices').upload(`${filename}.html`, htmlBlob, { upsert: true });
    if (htmlError) throw htmlError;
    // Get PDF via CloudConvert
    const pdfBlob = await generatePdfWithCloudConvert(htmlToUse);
    const { error: pdfError } = await supabase.storage.from('invoices').upload(`${filename}.pdf`, pdfBlob, { upsert: true });
    if (pdfError) throw pdfError;
    toast.success(`PDF generated with CloudConvert`);
    return `${filename}.pdf`;
  } catch (error) {
    console.error('CloudConvert PDF generation or HTML upload failed:', error);
    toast.error('Failed to generate/save invoice file.');
    throw error;
  }
}

// Utility: Always ensure Supabase links for style and logo
function prepSupabaseAssets(html: string): string {
  const logoUrl = 'https://apbzosbhkbbxnwsfchuc.supabase.co/storage/v1/object/public/templates/amlogo.png';
  const cssUrl = 'https://apbzosbhkbbxnwsfchuc.supabase.co/storage/v1/object/public/templates/style.css';
  let replaced = html;
  // Replace any style.css or assets.css link with supabase css
  replaced = replaced.replace(
    /(href|src)=["'][^"'>]*(assets\.css|style\.css)["']/gi,
    `href="${cssUrl}"`
  );
  // Remove all non-supabase style.css links, if any remain
  replaced = replaced.replace(
    /<link[^>]*rel=["']stylesheet["'][^>]*href=["'](?!https:\/\/apbzosbhkbbxnwsfchuc\.supabase\.co\/storage\/v1\/object\/public\/templates\/style\.css)[^"']*style\.css[^>]*>/gi,
    ''
  );
  // Replace any src for amlogo.png with supabase logo, robust to absolute/relative
  replaced = replaced.replace(
    /(src|href)=["'][^"'>]*amlogo\.png["']/gi,
    `src="${logoUrl}"`
  );
  // If correct style.css link is still missing, inject it in head
  if (!/https:\/\/apbzosbhkbbxnwsfchuc\.supabase\.co\/storage\/v1\/object\/public\/templates\/style\.css/i.test(replaced)) {
    replaced = replaced.replace(
      /<\/head>/i,
      `<link rel="stylesheet" href="${cssUrl}">\n</head>`
    );
  }
  return replaced;
}

// Add util at top:
function sanitizeFilenameSegment(str: string): string {
  let x = str
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[ěščřžýáíéúůóďťň]/gi, c => {
      const table = {'ě':'e','š':'s','č':'c','ř':'r','ž':'z','ý':'y','á':'a','í':'i','é':'e','ú':'u','ů':'u','ó':'o','ď':'d','ť':'t','ň':'n'};
      return table[c.toLowerCase()] || '';
    })
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return x.length ? x : 'unknown';
}
// 1. Move loadPendingPNGs function to top-level so it can be called in both useEffect and handleBulkUpload.

// Add at top:
function extractMonthAndYear(str: string): { mm: string; yyyy?: string } {
  // Czech and English months mapping
  const monthsCz = ['leden','únor','unor','březen','brezen','duben','květen','kveten','červen','cerven','červenec','cervenec','srpen','září','zari','říjen','rijen','listopad','prosinec'];
  const monthsEn = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  const norm = (str||'').toLowerCase().replace(/[.]/g, '').trim();
  // Try to extract number/MM from formats like "05/2024" or "5 2024"
  let m = norm.match(/^(\d{1,2})(?:[\s/.-]+(\d{2,4}))?$/);
  if (m) {
    const mm = m[1].padStart(2,'0');
    return m[2] ? { mm, yyyy: m[2] } : { mm };
  }
  // Try CZ month names
  for (let ix = 0; ix < monthsCz.length; ++ix) {
    if (norm.startsWith(monthsCz[ix]))
      return { mm: ((Math.floor(ix/2)+1).toString()).padStart(2,'0') };
  }
  // Try EN month names
  for (let ix = 0; ix < monthsEn.length; ++ix) {
    if (norm.startsWith(monthsEn[ix]))
      return { mm: (ix+1).toString().padStart(2,'0') };
  }
  // Fallback, not detected
  return { mm: '00' };
}
function ErrorBoundary({ children }) {
  const [error, setError] = useState(null);
  if (error) {
    return (
      <div className="p-8 text-red-600 text-center">
        <div className="font-bold text-2xl mb-4">Something went wrong</div>
        <div className="mb-2">{error.toString()}</div>
        <Button onClick={() => window.location.reload()}>Reload page</Button>
      </div>
    );
  }
  // Error boundary via try/catch until you can use ErrorBoundary component
  return (
    <>{children}</>
  );
}
export default function InvoicingTool() {
  const [pdfs, setPdfs] = useState([]);
  const [loading, setLoading] = useState(true);
  // Fields state
  const [startingNumber, setStartingNumber] = useState("");
  const [datumVystaveni, setDatumVystaveni] = useState("");
  const [datumSplatnosti, setDatumSplatnosti] = useState("");
  const [duzp, setDuzp] = useState("");
  const [mesicVycuctovani, setMesicVycuctovani] = useState("");
  // Add new state for exchange rate
  const [menovyKurz, setMenovyKurz] = useState("");
  const [uploading, setUploading] = useState(false);
  // New state for processing and OCR results
  const [processing, setProcessing] = useState(false);
  const [ocrResults, setOcrResults] = useState<{ username: string; text: string; }[]>([]);

  // 1. Add state for pendingPNGsCount
  const [pendingPNGsCount, setPendingPNGsCount] = useState(0);
  const errorRef = useRef(null);

  async function loadPendingPNGs() {
    const { data: files } = await supabase.storage.from('screenshots').list('');
    setPendingPNGsCount(
      Array.isArray(files) ? files.filter(f => f.name && f.name.endsWith('.png')).length : 0
    );
  }
  async function loadPdfs() {
    setLoading(true);
    const { data, error } = await supabase.storage.from("invoices").list("", { limit: 100 });
    console.log('Supabase .list() returned files:', data);
    if (data && data[0]) {
      console.log('First file object:', data[0]);
    }
    if (error) {
      setPdfs([]);
      toast.error("Error loading files: " + error.message);
    } else {
      // Show both HTML and PDF files
      setPdfs((data || []).filter(f => 
        f.name.toLowerCase().endsWith(".pdf") || 
        f.name.toLowerCase().endsWith(".html")
      ));
    }
    setLoading(false);
  }

  // Replace original useEffect's loadPendingPNGs with just call to loadPendingPNGs
  useEffect(() => { loadPendingPNGs(); }, [pdfs]); // keeps current UI/logic

  useEffect(() => { loadPdfs(); }, []);

  // For handleDelete(name):
  // Change confirmation logic so single deletes still prompt, but batch does not.
  async function handleDelete(name, skipConfirm = false) {
    if (!skipConfirm && !window.confirm(`Are you sure you want to delete ${name}?`)) return;
    const { error } = await supabase.storage.from("invoices").remove([name]);
    if (error) {
      toast.error("Failed to delete: " + error.message);
    } else {
      toast.success("File deleted");
      if (!skipConfirm) loadPdfs();
    }
  }

  function handlePreview(name) {
    const url =
      supabase.storage.from("invoices").getPublicUrl(name).data.publicUrl;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function handleDownload(name) {
    const url = supabase.storage.from("invoices").getPublicUrl(name).data.publicUrl;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch file");
      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
    } catch (e) {
      toast.error("Failed to download file");
    }
  }

  async function handleBulkUpload(e) {
    const files = Array.from(e.target.files || []).filter(f => f.type === 'image/png');
    if (files.length === 0) return toast.error("Only PNG screenshots supported.");
    setUploading(true);
    let success = 0, fail = 0;
    for (const file of files) {
      try {
        // Normalize filename by removing problematic chars
        const safeName = file.name.replace(/[^\w.-]/g, '_');
        const { error } = await supabase.storage.from('screenshots').upload(safeName, file, { upsert: true });
        if (error) {
          toast.error(`Failed to upload ${file.name}: ${error.message}`);
          fail++;
        } else {
          success++;
        }
      } catch (ex) {
        toast.error(`Exception uploading ${file.name}: ${ex.message}`);
        fail++;
      }
    }
    toast.success(`Upload complete: ${success} file(s) uploaded, ${fail} failed.`);
    setUploading(false);
    loadPendingPNGs(); // <-- immediately refresh badge count
  }

  async function generateInvoiceForCurrency(contact: any, campaigns: Array<{name: string, amount: number}>, currency: string, invoiceNumber: number) {
    try {
      // Step 1: Fetch correct HTML template
      const template = await fetchHtmlTemplate(contact.language, contact.vat_tariff, currency);
      if (!template) {
        toast.error(`Template not found for ${contact.language}_${contact.vat_tariff}_${currency}`);
        return;
      }

      // Step 2: Fill template with data
      const formData = {
        datumVystaveni,
        datumSplatnosti,
        duzp,
        mesicVycuctovani,
        menovyKurz
      };

      const filledHtml = fillHtmlTemplate(
        template.html_content, 
        formData, 
        contact, 
        campaigns, 
        invoiceNumber.toString(),
        template.templateFileName
      );

      // Pick mesic_vyuctovani value (translated for ENG templates)
      let mesicVal = formData.mesicVycuctovani;
      if ((template && template.templateFileName && template.templateFileName.toUpperCase().startsWith('ENG-'))) {
        mesicVal = translateMonthToEnglish(mesicVal || '');
      }
      // Update invoice file naming: remove 'invoice_' prefix, append _MM (converted month number from mesicVycuctovani) to suffix
      const { mm } = extractMonthAndYear(formData.mesicVycuctovani);
      const filename = `${invoiceNumber}_${contact.username.replace('@', '_')}_${currency}_${mm}`;
      await generatePdfFromHtml(filledHtml, filename);

      // Before uploading or generating, log each file name and segments
      console.log('Generating invoice filename:', filename);

      console.log(`Generated invoice ${invoiceNumber} for ${contact.username} (${currency.toUpperCase()})`);

    } catch (error) {
      console.error(`Error generating invoice for ${contact.username}:`, error);
      toast.error(`Failed to generate invoice for ${contact.username}`);
    }
  }
  async function handleProcess() {
    setProcessing(true);
    try {
      // Debug: Log all form values
      console.log('Form validation - Current values:', {
        startingNumber: `"${startingNumber}"`,
        datumVystaveni: `"${datumVystaveni}"`,
        datumSplatnosti: `"${datumSplatnosti}"`,
        duzp: `"${duzp}"`,
        mesicVycuctovani: `"${mesicVycuctovani}"`,
        menovyKurz: `"${menovyKurz}"`
      });

      // Check for trimmed values instead of just truthiness
      const trimmedValues = {
        startingNumber: startingNumber?.trim(),
        datumVystaveni: datumVystaveni?.trim(), 
        datumSplatnosti: datumSplatnosti?.trim(),
        duzp: duzp?.trim(),
        mesicVycuctovani: mesicVycuctovani?.trim(),
        menovyKurz: menovyKurz?.trim()
      };

      console.log('Trimmed values:', trimmedValues);

      if (!trimmedValues.startingNumber || !trimmedValues.datumVystaveni || !trimmedValues.datumSplatnosti || !trimmedValues.duzp || !trimmedValues.mesicVycuctovani || !trimmedValues.menovyKurz) {
        const missingFields = [];
        if (!trimmedValues.startingNumber) missingFields.push('Starting Number');
        if (!trimmedValues.datumVystaveni) missingFields.push('Datum vystavení');
        if (!trimmedValues.datumSplatnosti) missingFields.push('Datum splatnosti');
        if (!trimmedValues.duzp) missingFields.push('DUZP');
        if (!trimmedValues.mesicVycuctovani) missingFields.push('Měsíc vyúčtování');
        if (!trimmedValues.menovyKurz) missingFields.push('Měnový kurz');

        console.log('Missing fields:', missingFields);
        toast.error(`Please fill in these required fields: ${missingFields.join(', ')}`);
        setProcessing(false);
        return;
      }
      const { data: files, error } = await supabase.storage.from('screenshots').list('');
      if (error) throw error;
      if (!files) throw new Error('No files result from storage query.');
      const pngFiles = files.filter(f => f.name && f.name.endsWith('.png'));
      if (pngFiles.length === 0) {
        toast.error('No screenshots found to process');
        setProcessing(false);
        return;
      }
      const results = [];
      let currentInvoiceNumber = parseInt(trimmedValues.startingNumber);
      for (const file of pngFiles) {
        try {
          if (!file.name) continue;

          console.log(`Processing file: "${file.name}"`);
          const username = file.name.replace(/\.png$/i, '').replace(/_/g, '@');
          console.log(`Converted filename "${file.name}" to username: "${username}"`);
          const { data: urlData } = supabase.storage.from('screenshots').getPublicUrl(file.name);
          if (!urlData || !urlData.publicUrl) {
            toast.error(`Missing public URL for screenshot: ${file.name}`);
            continue;
          }
          // Step 1: OCR Analysis
          const visionResult = await analyzeScreenshotWithEdgeFunction(urlData.publicUrl);
          if (!visionResult || !visionResult.campaigns) {
            toast.error(`OCR failed for ${username}`);
            continue;
          }
          if (visionResult.campaigns.length === 0) {
            toast.error(`No campaigns found for ${username}`);
            continue;
          }
          // Step 2: Fetch Contact
          const contact = await fetchContactByUsername(username);
          if (!contact) {
            toast.error(`Contact not found: ${username}`);
            continue;
          }
          // Step 3: Determine Currency and Split if needed
          const currencyData = determineCurrency(visionResult.campaigns);
          if (!currencyData) {
            toast.error(`Currency logic failed for: ${username}`);
            continue;
          }
          if (currencyData.needsSplit) {
            if (currencyData.czk && currencyData.czk.length > 0) {
              await generateInvoiceForCurrency(contact, currencyData.czk, 'czk', currentInvoiceNumber++);
            }
            if (currencyData.eur && currencyData.eur.length > 0) {
              await generateInvoiceForCurrency(contact, currencyData.eur, 'eur', currentInvoiceNumber++);
            }
          } else {
            await generateInvoiceForCurrency(contact, currencyData.campaigns, currencyData.currency, currentInvoiceNumber++);
          }
          results.push({ username, contact, campaigns: visionResult.campaigns });
        } catch (rowError) {
          console.error('Processing row failed:', rowError);
          toast.error(`Invoice row failed: ${rowError.message}`);
        }
      }
      toast.success(`Generated invoices for ${results.length} screenshots!`);
      // --- Delete all PNG screenshots after processing ---
      if (pngFiles.length > 0) {
        const pngNames = pngFiles.map(f => f.name);
        const { error: delErr } = await supabase.storage.from('screenshots').remove(pngNames);
        if (delErr) {
          toast.error('Failed to clear screenshots after processing.');
        }
      }
      loadPdfs();
    } catch (e) {
      errorRef.current = e;
      toast.error(`Critical processing error: ${e.message}`);
      console.error('Processing error:', e);
    }
    setProcessing(false);
  }

  const htmlFiles = pdfs.filter(f => f.name.toLowerCase().endsWith('.html'));
  const pdfFiles = pdfs.filter(f => f.name.toLowerCase().endsWith('.pdf'));
  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col items-center bg-gradient-to-br from-background from-40% to-primary/5 py-10 px-2">
        <div className="w-full max-w-3xl flex flex-col gap-8">
          {/* Entry Form + Actions Row */}
          <Card className="bg-card/80 mb-6 relative overflow-visible">
            <CardHeader className="pb-2 flex flex-row items-end gap-4 justify-between">
              <div className="flex-1">
                <CardTitle className="text-primary text-base mb-1">Invoicing Parameters</CardTitle>
              </div>
              <div className="flex gap-2 items-center">
                <label htmlFor="bulk-upload" className="shrink-0">
                  {/* 2. In Bulk Upload button's JSX: */}
                  <Button asChild type="button" size="sm" variant="secondary" disabled={uploading} title="Bulk upload PNG screenshots" className="relative">
                    <span>
                      <UploadCloud className="w-4 h-4 mr-1.5 inline-block align-[-2px]" /> {uploading ? "Uploading…" : "Bulk Upload PNGs"}
                      {pendingPNGsCount > 0 && (
                        <span className="absolute -top-2 -right-2 bg-white text-neutral-900 text-sm font-extrabold rounded-full border border-gray-300 shadow px-2 py-0.5 min-w-[22px] text-center pointer-events-none select-none z-10">
                          {pendingPNGsCount}
                        </span>
                      )}
                    </span>
                  </Button>
                  <input id="bulk-upload" type="file" accept="image/png" multiple className="hidden" onChange={handleBulkUpload} disabled={uploading} />
                </label>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Affiliate vyúčtování starting number</Label>
                  <Input
                    value={startingNumber}
                    onChange={e => setStartingNumber(e.target.value)}
                    placeholder="Např. 1001"
                    type="number"
                    min={0}
                  />
                </div>
                <div>
                  <Label>Datum vystavení</Label>
                  <Input
                    value={datumVystaveni}
                    onChange={e => setDatumVystaveni(e.target.value)}
                    type="date"
                  />
                </div>
                <div>
                  <Label>Datum splatnosti</Label>
                  <Input
                    value={datumSplatnosti}
                    onChange={e => setDatumSplatnosti(e.target.value)}
                    type="date"
                  />
                </div>
                <div>
                  <Label>DUZP</Label>
                  <Input
                    value={duzp}
                    onChange={e => setDuzp(e.target.value)}
                    type="date"
                  />
                </div>
                <div className="md:col-span-2">
                  <Label>Měsíc vyučtování</Label>
                  <Input
                    value={mesicVycuctovani}
                    onChange={e => setMesicVycuctovani(e.target.value)}
                    placeholder="Např. 05/2024 nebo Květen 2024"
                  />
                </div>
                <div className="md:col-span-2">
                  <Label>Měnový kurz</Label>
                  <Input
                    value={menovyKurz}
                    onChange={e => setMenovyKurz(e.target.value)}
                    placeholder="Např. 25.50"
                    type="number"
                    step="0.01"
                  />
                </div>
              </div>
            </CardContent>
            {/* Place Process button in persistent footer bar */}
            <div className="w-full sticky bottom-0 left-0 z-10 bg-muted/95 border-t border-border pt-3 pb-2 flex justify-center px-6" style={{backdropFilter: 'blur(2px)'}}>
              <Button type="button" size="lg" variant="default" className="px-8" onClick={handleProcess} disabled={processing}>
                {processing ? "Processing..." : "Process"}
              </Button>
            </div>
          </Card>

          {/* Processed Invoices split into HTML and PDF lists */}
          <Card className="mb-8 bg-card/80 shadow">
            {/* HTML List */}
            <CardHeader className="flex flex-row items-center gap-3 pb-2 justify-between">
              <div className="flex items-center gap-3">
                <FileText className="w-6 h-6 text-primary" />
                <CardTitle className="text-base md:text-lg tracking-tight text-primary">Generated HTMLs</CardTitle>
              </div>
              <div className="flex gap-2 ml-auto">
                <Button size="sm" variant="outline" onClick={async () => {
                  for (const file of htmlFiles) await handleDownload(file.name);
                }} disabled={loading || htmlFiles.length===0}>Download All</Button>
                <Button size="sm" variant="destructive" onClick={async () => {
                  if (!window.confirm('Delete ALL HTMLs? This cannot be undone.')) return;
                  for (const file of htmlFiles) await handleDelete(file.name, true);
                  loadPdfs();
                }} disabled={loading || htmlFiles.length===0}>Delete All</Button>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="text-center text-muted-foreground py-8">Loading files…</div>
              ) : htmlFiles.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground">No generated HTMLs found.</div>
              ) : (
                <table className="w-full text-sm mb-7">
                  <thead>
                    <tr className="text-muted-foreground border-b">
                      <th className="text-left p-2">Name</th>
                      <th className="w-1"></th><th className="w-1"></th><th className="w-1"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {htmlFiles.map(file => (
                      <tr key={file.name} className="border-b hover:bg-accent/40 group">
                        <td className="p-2 font-mono">{file.name}</td>
                        <td className="p-2 text-center"><Button size="icon" variant="secondary" title="Preview File" onClick={() => handlePreview(file.name)}><Eye className="w-4 h-4" /></Button></td>
                        <td className="p-2 text-center"><Button size="icon" variant="ghost" title="Download File" onClick={() => handleDownload(file.name)}><Download className="w-4 h-4" /></Button></td>
                        <td className="p-2 text-center"><Button size="icon" variant="destructive" title="Delete File" onClick={() => handleDelete(file.name)}><Trash2 className="w-4 h-4" /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>

            {/* PDF List */}
            <CardHeader className="flex flex-row items-center gap-3 pt-2 pb-2 justify-between border-t border-border">
              <div className="flex items-center gap-3">
                <FileText className="w-6 h-6 text-primary" />
                <CardTitle className="text-base md:text-lg tracking-tight text-primary">Generated PDFs</CardTitle>
              </div>
              <div className="flex gap-2 ml-auto">
                <Button size="sm" variant="outline" onClick={async () => {
                  for (const file of pdfFiles) await handleDownload(file.name);
                }} disabled={loading || pdfFiles.length===0}>Download All</Button>
                <Button size="sm" variant="destructive" onClick={async () => {
                  if (!window.confirm('Delete ALL PDFs? This cannot be undone.')) return;
                  for (const file of pdfFiles) await handleDelete(file.name, true);
                  loadPdfs();
                }} disabled={loading || pdfFiles.length===0}>Delete All</Button>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="text-center text-muted-foreground py-8">Loading files…</div>
              ) : pdfFiles.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground">No generated PDFs found.</div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b">
                      <th className="text-left p-2">Name</th>
                      <th className="w-1"></th><th className="w-1"></th><th className="w-1"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pdfFiles.map(file => (
                      <tr key={file.name} className="border-b hover:bg-accent/40 group">
                        <td className="p-2 font-mono">{file.name}</td>
                        <td className="p-2 text-center"><Button size="icon" variant="secondary" title="Preview File" onClick={() => handlePreview(file.name)}><Eye className="w-4 h-4" /></Button></td>
                        <td className="p-2 text-center"><Button size="icon" variant="ghost" title="Download File" onClick={() => handleDownload(file.name)}><Download className="w-4 h-4" /></Button></td>
                        <td className="p-2 text-center"><Button size="icon" variant="destructive" title="Delete File" onClick={() => handleDelete(file.name)}><Trash2 className="w-4 h-4" /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </ErrorBoundary>
  );
}
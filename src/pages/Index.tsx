import { useState, useRef, useEffect } from "react";
import Papa from "papaparse";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell
} from "@/components/ui/table";
import { Plus, Search, Upload } from "lucide-react";
import { ChevronUp, ChevronDown, ChevronsUpDown, Pencil } from "lucide-react";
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
import { useForm } from "react-hook-form";
import {
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormField,
} from "@/components/ui/form";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

// Type reflecting provided CSV structure
const FIELDS = [
  "priority",
  "firstname",
  "lastname",
  "username",
  "companyName",
  "street",
  "city",
  "country",
  "zipcode",
  "companyId",
  "vatId",
  "minPayout",
  "payoutData",
  "payoutDataEur", // ADDED
  "language",         // new field
  "vatTariff",         // new field
];

// const INITIAL_CONTACTS = [
//   {
//     priority: "",
//     firstname: "Julien",
//     lastname: "Josset",
//     username: "account@north-star.network",
//     companyName: "North Star Media",
//     street: "45 rue Jaune Jaures",
//     city: "Levallois-Perret",
//     country: "FR",
//     zipcode: "92300",
//     companyId: "833 840 150",
//     vatId: "FR72 833 840 150",
//     minPayout: "4",
//     payoutData:
//       "Beneficiary name: S.A.S. NORTH STAR NETWORK, IBAN: FR7616706050925398484964431, Bank name: Credit Agricole Nord de France, Bank code: AGRIFRPP867 , Bank address: 10 Avenue Foch Bp 369 59020 Lille Cedex, Bank SWIFT/BIC code: AGRIFRPP867",
//     payoutDataEur: "",
//     language: "",
//     vatTariff: "",
//   },
//   {
//     priority: "",
//     firstname: "Jozef",
//     lastname: "Kulich",
//     username: "kulichdodo@gmail.com",
//     companyName: "fyzicka osoba",
//     street: "Piešť 1 č.30",
//     city: "Detva",
//     country: "SK",
//     zipcode: "96212",
//     companyId: "10",
//     vatId: "",
//     minPayout: "4",
//     payoutData:
//       "Beneficiary name: Jozef Kulich, IBAN: Sk9665000000000096049772, Bank name: Poštová Banka, Bank code:  6500, Bank address:  Dvořákovo nábrežie 4 811 02 Bratislava 2, Bank SWIFT/BIC code: POBNSKBA",
//     payoutDataEur: "",
//     language: "",
//     vatTariff: "",
//   },
//   {
//     priority: "",
//     firstname: "Radek",
//     lastname: "Lovčík",
//     username: "cinkackaczsk@gmail.com",
//     companyName: "Cinkačka CZ/SK",
//     street: "Dobrovodská 122",
//     city: "České Budějovice",
//     country: "CZ",
//     zipcode: "37006",
//     companyId: "208121306",
//     vatId: "",
//     minPayout: "4",
//     payoutData:
//       "Beneficiary name: Radek Lovčík, IBAN: 4093023073/0800, Bank name: Česká spořitelna, Bank code: 0800, Bank address: Praha 4, Olbrachtova 1929/62, 140 00, Bank SWIFT/BIC code: GIBACZPX",
//     payoutDataEur: "",
//     language: "",
//     vatTariff: "",
//   },
//   {
//     priority: "",
//     firstname: "Anna",
//     lastname: "Musílková",
//     username: "annamusilkova@gmail.com",
//     companyName: "BosCreal.co",
//     street: "Šlikova 27",
//     city: "PRAHA",
//     country: "CZ",
//     zipcode: "16900",
//     companyId: "75559200",
//     vatId: "Cz75559200",
//     minPayout: "4",
//     payoutData:
//       "Beneficiary name: Anna Musílková , IBAN: 49945130, Bank name: Revolut Bank UAB  , Bank code: 042909, Bank address: Revolut Bank UAB  Konstitucijos ave. 21B, 08130, Vilnius, Lithuania, Bank SWIFT/BIC code: REVOLT21",
//     payoutDataEur: "",
//     language: "",
//     vatTariff: "",
//   },
//   {
//     priority: "",
//     firstname: "David",
//     lastname: "Meskhiia",
//     username: "corp.dm.ltd@gmail.com",
//     companyName: "DM CORP LTD",
//     street: "127",
//     city: "Zaporizha",
//     country: "US",
//     zipcode: "69069",
//     companyId: "DM CORP LTD",
//     vatId: "",
//     minPayout: "4",
//     payoutData: "Bank address: 127",
//     payoutDataEur: "",
//     language: "",
//     vatTariff: "",
//   },
// ];

export default function Index() {
  const [contacts, setContacts] = useState([]); // Start empty: load from Supabase
  const [errorMsg, setErrorMsg] = useState("");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importDialog, setImportDialog] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvRows, setCsvRows] = useState([]); // always array
  const [csvPreview, setCsvPreview] = useState([]); // always array
  const [importSummary, setImportSummary] = useState({ update: 0, add: 0 });
  const csvTextareaRef = useRef(null);
  const [csvFileName, setCsvFileName] = useState("");
  const [csvWarning, setCsvWarning] = useState("");
  const REQUIRED_HEADERS = ["username"];

  const [sortField, setSortField] = useState(null);  // field currently sorted
  const [sortDirection, setSortDirection] = useState(null); // 'asc' | 'desc' | null

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const editForm = useForm({ defaultValues: { ...FIELDS.reduce((acc, k) => (acc[k] = "", acc), {}) } });
  // Load contacts from Supabase on mount
  useEffect(() => {
    async function loadContacts() {
      try {
        const { data, error } = await supabase
          .from("contacts")
          .select("*")
          .order("lastname", { ascending: true });
        if (error) {
          setErrorMsg("Supabase error: " + error.message);
          console.error("Supabase fetch error:", error);
        } else {
          setContacts(data || []);
          setErrorMsg("");
        }
      } catch (ex) {
        setErrorMsg("Failed to connect to Supabase: " + String(ex));
        console.error("Supabase load error", ex);
      }
    }
    loadContacts();
  }, []);

  // Table sort logic
  function handleSort(field) {
    if (sortField !== field) {
      setSortField(field);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else if (sortDirection === 'desc') {
      setSortField(null);
      setSortDirection(null);
    } else {
      setSortDirection('asc');
    }
  }

  // Compose sortable data
  const filtered = contacts
    .filter(contact =>
      Object.values(contact).some(v =>
        String(v || "").toLowerCase().includes(search.toLowerCase())
      )
    )
    .slice(); // make copy

  if (sortField && sortDirection) {
    filtered.sort((a, b) => {
      const va = a[sortField] || "";
      const vb = b[sortField] || "";
      if (va < vb) return sortDirection === 'asc' ? -1 : 1;
      if (va > vb) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }

  const form = useForm({
    defaultValues: {
      priority: "",
      firstname: "",
      lastname: "",
      username: "",
      companyName: "",
      street: "",
      city: "",
      country: "",
      zipcode: "",
      companyId: "",
      vatId: "",
      minPayout: "",
      payoutData: "",
      payoutDataEur: "",
      language: "",
      vatTariff: "",
    }
  });

  // Save (upsert) contact to Supabase
  async function upsertContact(contact) {
    try {
      const { error } = await supabase
        .from("contacts")
        .upsert([contact], { onConflict: ["username"] });
      if (error) {
        setErrorMsg("Supabase upsert error: " + error.message);
        console.error("Upsert error", error);
      } else {
        setErrorMsg("");
      }
    } catch (ex) {
      setErrorMsg("Failed to upsert contact: " + String(ex));
      console.error("Upsert failure", ex);
    }
  }
  // Add/edit single contact
  const onSubmit = async (data) => {
    await upsertContact(data);
    // Reload contacts after save
    try {
      const { data: contactsData, error } = await supabase.from("contacts").select("*");
      if (error) {
        setErrorMsg("Supabase error: " + error.message);
        console.error("Reload error", error);
      }
      setContacts(contactsData || []);
    } catch (ex) {
      setErrorMsg("Reload error: " + String(ex));
      console.error("Reload exception", ex);
    }
    setDialogOpen(false);
    form.reset();
  };

  function handleEdit(contact) {
    setEditingContact(contact);
    editForm.reset({ ...contact });
    setEditDialogOpen(true);
  }
  async function onEditSubmit(data) {
    await upsertContact(data);
    // reload updated contacts
    const { data: contactsData } = await supabase.from("contacts").select("*");
    setContacts(contactsData || []);
    setEditDialogOpen(false);
    setEditingContact(null);
  }

  // CSV Parsing and Import Logic
  function parseCsv(text) {
    // Parse CSV with PapaParse (auto-detect delimiter and handle quoted fields)
    let result = Papa.parse(text.trim(), { header: true, skipEmptyLines: true });
    if (!result.data || result.data.length === 0) {
      setCsvWarning("No data found in CSV.");
      return [];
    }
    const rows = result.data;
    const headers = result.meta.fields || [];
    // Lower-case, whitespace-less headers for matching
    let headerSimple = headers.map(h => h.toLowerCase().replace(/\s+/g, ""));
    const missing = REQUIRED_HEADERS.filter(h => !headerSimple.includes(h));
    // Warn if missing required columns
    if (missing.length > 0) {
      setCsvWarning(
        `Missing required column(s): ${missing.join(", ")}. Please check your CSV header. Found: [${headers.join(", ")}].`
      );
      return [];
    } else {
      setCsvWarning("");
    }
    // Map CSV column names to app field keys
    const FIELD_KEYS = {
      priority: "priority",
      firstname: "firstname",
      lastname: "lastname",
      username: "username",
      email: "username",
      companyname: "companyName",
      street: "street",
      city: "city",
      country: "country",
      zipcode: "zipcode",
      companyid: "companyId",
      vatid: "vatId",
      minpayout: "minPayout",
      payoutdata: "payoutData",
      payoutdataeur: "payoutDataEur",
      language: "language",
      vattariff: "vatTariff",
    };
    // Remap each row to internal field keys, now with robust header normalization
    const mappedRows = rows.map((row) => {
      let result = {};
      Object.entries(row).forEach(([header, value]) => {
        // Remove all non-alphanumeric for robust mapping
        let normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
        let fieldKey = FIELD_KEYS[normalizedHeader] || null;
        if (fieldKey) result[fieldKey] = value == null ? "" : String(value);
      });
      if (!result.username) return null;
      return result;
    }).filter(Boolean);
    if (!mappedRows.length) {
      setCsvWarning(`CSV has correct headers but no rows with usable data. Found header: [${headers.join(", ")}].`);
    } else {
      setCsvWarning("");
    }
    return mappedRows;
  }

  // Preview CSV when user pastes input
  function handleCsvPaste(e) {
    const text = e.target.value;
    setCsvText(text);
    let rows = parseCsv(text);
    if (!Array.isArray(rows)) rows = [];
    setCsvRows(rows);
    setCsvPreview(rows.slice(0, 5));
    // Compute import summary
    let update = 0, add = 0;
    rows.forEach(row => {
      if (contacts.some(c => c.username === row.username)) update++;
      else add++;
    });
    setImportSummary({ update, add });
  }

  // Handle CSV file upload
  function handleCsvFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = function(event) {
      const text = event.target.result;
      setCsvText(text);
      let rows = parseCsv(text);
      if (!Array.isArray(rows)) rows = [];
      setCsvRows(rows);
      setCsvPreview(rows.slice(0, 5));
      // import summary
      let update = 0, add = 0;
      rows.forEach(row => {
        if (contacts.some(c => c.username === row.username)) update++;
        else add++;
      });
      setImportSummary({ update, add });
    };
    reader.readAsText(file);
  }

  // Perform the bulk import
  async function doBulkImport(e) {
    e.preventDefault();
    if (!csvRows.length) {
      toast.error("No data to import");
      return;
    }
    toast.loading("Importing contacts to Supabase...");
    console.log("CSV rows to import:", csvRows);
    try {
      const { data: upserted, error } = await supabase
        .from("contacts")
        .upsert(csvRows, { onConflict: ["username"] })
        .select();
      console.log("Supabase upsert response:", upserted, error);
      if (error) {
        setErrorMsg("Supabase bulk upsert error: " + error.message);
        toast.error("Bulk import failed: " + error.message);
        return;
      }
      toast.success(`Imported ${csvRows.length} contact(s) successfully!`);
      // Refresh table from server
      const { data: contactsData, error: fetchError } = await supabase.from("contacts").select("*");
      if (fetchError) {
        setErrorMsg("Supabase error: " + fetchError.message);
        toast.error("Failed to reload contacts: " + fetchError.message);
      }
      setContacts(contactsData || []);
      setErrorMsg("");
      setImportDialog(false);
      setCsvRows([]);
      setCsvPreview([]);
      setCsvText("");
      setCsvFileName("");
      setImportSummary({ update: 0, add: 0 });
      setCsvWarning("");
    } catch (ex) {
      setErrorMsg("Bulk import error: " + String(ex));
      toast.error("Bulk import error: " + String(ex));
      console.error("Bulk import failure", ex);
    }
  }
  return (
    <div className="min-h-screen flex flex-col items-center bg-gradient-to-br from-background from-40% to-primary/5 py-10 px-2">
      {errorMsg && (
        <div className="bg-red-100 text-red-800 border border-red-300 px-4 py-3 my-4 text-center rounded font-semibold">
          {errorMsg}
        </div>
      )}
      <Card className="w-full max-w-6xl shadow-xl border-0 bg-card/70">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <div>
            <CardTitle className="text-2xl font-semibold tracking-tight text-primary flex items-center gap-3">
              Contacts
            </CardTitle>
            <div className="text-muted-foreground text-base mt-1">Directory of all business contacts</div>
          </div>
          <div className="flex gap-2">
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="default" className="gap-2">
                  <Plus className="w-4 h-4" /> Add Contact
                </Button>
              </DialogTrigger>
              {/* ADD CONTACT DIALOG */}
              <DialogContent className="max-w-2xl flex flex-col min-h-[70vh] max-h-[90vh] p-0 overflow-hidden">
                <DialogHeaderUI className="px-6 pt-6">
                  <DialogTitle>Add Contact</DialogTitle>
                  <DialogDescription>Fill out all contact details below.</DialogDescription>
                </DialogHeaderUI>
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col min-h-0 flex-1 overflow-hidden px-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto flex-1 pr-2 pb-4" style={{ maxHeight: '48vh' }}>
                      {FIELDS.map((field) => (
                        <FormField
                          key={field}
                          control={form.control}
                          name={field}
                          rules={
                            field === "username"
                              ? {
                                  required: "Username (email) is required.",
                                  pattern: {
                                    value: /^[^@\s]+@[^@\s]+\.[^@\s]+$/, message: "Enter a valid email."
                                  },
                                }
                              : field === "firstname" || field === "lastname" || field === "companyName"
                              ? { required: `${field.charAt(0).toUpperCase() + field.substring(1)} is required.` }
                              : {}
                          }
                          render={({ field: fprops }) => (
                            <FormItem>
                              <FormLabel>
                                {(() => {
                                  switch (field) {
                                    case "priority": return "Priority";
                                    case "firstname": return "First Name";
                                    case "lastname": return "Last Name";
                                    case "username": return "Username (email)";
                                    case "companyName": return "Company Name";
                                    case "street": return "Street";
                                    case "city": return "City";
                                    case "country": return "Country";
                                    case "zipcode": return "Zip Code";
                                    case "companyId": return "Company ID";
                                    case "vatId": return "VAT ID";
                                    case "minPayout": return "Min. payout";
                                    case "payoutData": return "Payout data";
                                    case "payoutDataEur": return "Payout Data EUR";
                                    case "language": return "Language";
                                    case "vatTariff": return "VAT Tariff";
                                    default: return field;
                                  }
                                })()}
                              </FormLabel>
                              <FormControl>
                                <Input placeholder={(() => {
                                  switch (field) {
                                    case "priority": return "";
                                    case "payoutData": return "Bank details, IBAN, etc.";
                                    case "payoutDataEur": return "Bank details, IBAN, etc. (EUR)";
                                    case "language": return "Language";
                                    case "vatTariff": return "VAT Tariff";
                                    default: return field.charAt(0).toUpperCase() + field.slice(1);
                                  }
                                })()} {...fprops} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      ))}
                    </div>
                  </form>
                </Form>
                <div className="w-full absolute bottom-0 left-0 z-30 bg-muted/95 border-t pt-3 pb-2 flex gap-2 justify-end px-6" style={{backdropFilter: 'blur(2px)'}}>
                  <DialogClose asChild>
                    <Button type="button" variant="ghost">Cancel</Button>
                  </DialogClose>
                  <Button
                    type="submit"
                    variant="default"
                    form={form.formId} // ensure button submits the correct form
                    onClick={() => form.handleSubmit(onSubmit)()}
                  >Add</Button>
                </div>
              </DialogContent>
            </Dialog>
            <Dialog open={importDialog} onOpenChange={setImportDialog}>
              <DialogTrigger asChild>
                <Button size="sm" variant="secondary" className="gap-2">
                  <Upload className="w-4 h-4" /> Bulk Import
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-xl" style={{ maxHeight: 600, display: 'flex', flexDirection: 'column' }}>
                <DialogHeaderUI>
                  <DialogTitle>Bulk Import Contacts</DialogTitle>
                  <DialogDescription>Paste or upload CSV below. Preview and import are always shown under the input area.</DialogDescription>
                </DialogHeaderUI>
                <form onSubmit={doBulkImport} className="space-y-0 flex flex-col flex-1 min-h-0">
                  {/* INPUT AREA, now always at the top */}
                  <div className="flex flex-col md:flex-row gap-4 items-start md:items-center mb-4 pb-2 border-b">
                    <div>
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        className="block w-full text-xs"
                        onChange={handleCsvFile}
                        style={{ maxWidth: 210 }}
                      />
                      {csvFileName && <span className="block text-green-800 text-xs mt-1">File: {csvFileName}</span>}
                    </div>
                    <span className="text-muted-foreground text-xs hidden md:inline">or</span>
                    <textarea
                      ref={csvTextareaRef}
                      className="w-full md:w-72 h-24 border rounded p-2 font-mono text-xs resize-y"
                      value={csvText}
                      onChange={handleCsvPaste}
                      placeholder={`Paste CSV here (first row should have headers). Example:\npriority,firstname,lastname,username,companyName,...,language,vatTariff`}
                    />
                  </div>
                  {csvWarning && (
                    <div className="text-red-700 bg-red-100 border border-red-300 rounded p-2 text-xs my-2 whitespace-pre-wrap">
                      {csvWarning}
                    </div>
                  )}
                  {/* PREVIEW AREA always below input */}
                  {csvPreview.length > 0 && (
                    <div className="border rounded bg-muted/30 p-2 mb-3 flex-1 overflow-auto" style={{ maxHeight: 220 }}>
                      <div className="mb-1 text-xs text-muted-foreground font-semibold">Preview ({csvPreview.length} rows):</div>
                      <div className="overflow-x-auto max-w-full">
                        <table className="min-w-max text-xs border-collapse">
                          <thead>
                            <tr>
                              {FIELDS.map(f => <th className="text-left border-b px-2" key={f}>{f}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {csvPreview.map((row, i) => (
                              <tr key={i} className="even:bg-accent/20">
                                {FIELDS.map(f => (
                                  <td className="px-2 whitespace-nowrap border-b" key={f}>{row[f]}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">
                        <b>On import:</b> <span className="text-primary font-semibold">{importSummary.add} added</span>, <span className="text-yellow-700 font-semibold">{importSummary.update} updated</span>.
                      </div>
                    </div>
                  )}
                  {/* ACTIONS BAR stays sticky bottom */}
                  <DialogFooter className="mt-auto sticky bottom-0 bg-white bg-opacity-90 z-10 border-t pt-3 flex flex-row gap-2 justify-end" style={{backdropFilter: 'blur(2px)'}}>
                    <DialogClose asChild>
                      <Button type="button" variant="ghost">Cancel</Button>
                    </DialogClose>
                    <Button type="submit" variant="default" disabled={!Array.isArray(csvRows) || !csvRows.length || !!csvWarning}>Import</Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row items-center md:justify-between gap-4 mb-4">
            <div className="relative w-full md:w-64">
              <Input
                className="pr-9"
                placeholder="Search contacts…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              <Search className="absolute right-2 top-2.5 text-muted-foreground w-4 h-4" />
            </div>
          </div>

          {/* EDIT CONTACT DIALOG */}
          <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
            <DialogContent className="max-w-2xl flex flex-col min-h-[70vh] max-h-[90vh] p-0 overflow-hidden">
              <DialogHeaderUI className="px-6 pt-6">
                <DialogTitle>Edit Contact</DialogTitle>
                <DialogDescription>Change fields and save. Username (email) is the unique key.</DialogDescription>
              </DialogHeaderUI>
              <Form {...editForm}>
                <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="flex flex-col min-h-0 flex-1 overflow-hidden px-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto flex-1 pr-2 pb-4" style={{ maxHeight: '48vh' }}>
                    {FIELDS.map((field) => (
                      <FormField
                        key={field}
                        control={editForm.control}
                        name={field}
                        rules={field === "username"
                          ? {
                              required: "Username (email) is required.",
                              pattern: { value: /^[^@\s]+@[^@\s]+\.[^@\s]+$/, message: "Enter a valid email." },
                            }
                          : field === "firstname" || field === "lastname" || field === "companyName"
                          ? { required: `${field.charAt(0).toUpperCase() + field.substring(1)} is required.` }
                          : {}}
                        render={({ field: fprops }) => (
                          <FormItem>
                            <FormLabel>{(() => {
                              switch (field) {
                                case "priority": return "Priority";
                                case "firstname": return "First Name";
                                case "lastname": return "Last Name";
                                case "username": return "Username (email)";
                                case "companyName": return "Company Name";
                                case "street": return "Street";
                                case "city": return "City";
                                case "country": return "Country";
                                case "zipcode": return "Zip Code";
                                case "companyId": return "Company ID";
                                case "vatId": return "VAT ID";
                                case "minPayout": return "Min. payout";
                                case "payoutData": return "Payout data";
                                case "payoutDataEur": return "Payout Data EUR";
                                case "language": return "Language";
                                case "vatTariff": return "VAT Tariff";
                                default: return field;
                              }
                            })()}</FormLabel>
                            <FormControl>
                              <Input placeholder={(() => {
                                switch (field) {
                                  case "priority": return "";
                                  case "payoutData": return "Bank details, IBAN, etc.";
                                  case "payoutDataEur": return "Bank details, IBAN, etc. (EUR)";
                                  case "language": return "Language";
                                  case "vatTariff": return "VAT Tariff";
                                  default: return field.charAt(0).toUpperCase() + field.slice(1);
                                }
                              })()} {...fprops} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    ))}
                  </div>
                </form>
              </Form>
              <div className="w-full absolute bottom-0 left-0 z-30 bg-muted/95 border-t pt-3 pb-2 flex gap-2 justify-end px-6" style={{backdropFilter: 'blur(2px)'}}>
                <DialogClose asChild>
                  <Button type="button" variant="ghost">Cancel</Button>
                </DialogClose>
                <Button
                  type="submit"
                  variant="default"
                  form={editForm.formId} // ensure button submits the correct form
                  onClick={() => editForm.handleSubmit(onEditSubmit)()}
                >Save</Button>
              </div>
            </DialogContent>
          </Dialog>
          <div className="overflow-x-auto rounded-lg border bg-background">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10"></TableHead>
                  <TableHead className="w-12">#</TableHead>
                  {FIELDS.map(field => (
                    <TableHead key={field} className="whitespace-nowrap cursor-pointer select-none" onClick={() => handleSort(field)}>
                      <span className="inline-flex items-center gap-1">
                        {(() => {
                          switch (field) {
                            case "priority": return "Priority";
                            case "firstname": return "First Name";
                            case "lastname": return "Last Name";
                            case "username": return "Username (email)";
                            case "companyName": return "Company Name";
                            case "street": return "Street";
                            case "city": return "City";
                            case "country": return "Country";
                            case "zipcode": return "Zip Code";
                            case "companyId": return "Company ID";
                            case "vatId": return "VAT ID";
                            case "minPayout": return "Min. payout";
                            case "payoutData": return "Payout data";
                            case "payoutDataEur": return "Payout Data EUR";
                            case "language": return "Language";
                            case "vatTariff": return "VAT Tariff";
                            default: return field;
                          }
                        })()}
                        {sortField === field ? (
                          sortDirection === 'asc' ? <ChevronUp className="w-4 h-4 text-muted-foreground" />
                          : sortDirection === 'desc' ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                          : <ChevronsUpDown className="w-4 h-4 text-muted-foreground" />
                        ) : (
                          <ChevronsUpDown className="w-4 h-4 opacity-30 hover:opacity-70 group-hover:opacity-100" />
                        )}
                      </span>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={FIELDS.length + 2} className="text-center text-muted-foreground py-8">
                      No contacts found.
                    </TableCell>
                  </TableRow>
                )}
                {filtered.map((contact, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="px-2" onClick={() => handleEdit(contact)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                    </TableCell>
                    <TableCell>{i + 1}</TableCell>
                    {FIELDS.map(field => (
                      <TableCell key={field} className="whitespace-nowrap max-w-xs overflow-x-auto">
                        {contact[field]}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
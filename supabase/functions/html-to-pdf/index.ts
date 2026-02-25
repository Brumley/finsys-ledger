// supabase/functions/html-to-pdf/index.ts
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { chromium } from 'https://deno.land/x/playwright@1.41.1/mod.ts';

async function htmlToPdf(html: string): Promise<Uint8Array> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  await browser.close();
  return pdf;
}

async function urlToPdf(url: string): Promise<Uint8Array> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load' });
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  await browser.close();
  return pdf;
}

serve(async (req) => {
  try {
    const { html, url } = await req.json();
    let pdf: Uint8Array;
    if (html) {
      pdf = await htmlToPdf(html);
    } else if (url) {
      pdf = await urlToPdf(url);
    } else {
      return new Response(JSON.stringify({ error: 'Missing html or url field' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="invoice.pdf"',
      },
      status: 200,
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
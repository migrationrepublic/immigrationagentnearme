import { NextRequest, NextResponse } from "next/server";
import { getVerifiedAdminId } from "@/lib/auth";
import { InvoiceService } from "@/modules/crm/services/invoice.service";
import { InvoicePdfService } from "@/modules/crm/services/invoicePdf.service";
import { SettingsService } from "@/modules/settings/services/settings.service";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Admin-only: verified JWT (getClaims) + admins-table membership.
  const adminId = await getVerifiedAdminId();
  if (!adminId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Fetch the invoice + settings once each (InvoiceService.generatePdf
    // would otherwise re-fetch the same invoice a second time).
    const [invoice, settings] = await Promise.all([
      InvoiceService.getInvoiceById(id),
      SettingsService.getSettings(),
    ]);
    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const pdfBuffer = await InvoicePdfService.generate(invoice, settings);
    const download = req.nextUrl.searchParams.get("download") === "1";

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${invoice.invoice_number}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("Invoice PDF route error:", e);
    return NextResponse.json({ error: "Failed to generate invoice PDF" }, { status: 500 });
  }
}

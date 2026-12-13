import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { formatRupiah } from '$lib/utils/detect';

export type InvoicePdfData = {
	invoiceNumber: string;
	status: string;
	issuedDate: string;
	dueDate: string;
	amountIdr: number;
	paidIdr: number;
	notes: string | null;
	productName: string | null;
	client: {
		name: string;
		picName: string | null;
		picWa: string | null;
		city: string | null;
		address: string | null;
		email: string | null;
	};
	billingProfile: {
		companyName: string;
		tagline: string;
		phone: string;
		email: string;
		bankInfo: string;
		footerNote: string;
	};
	payments: Array<{
		paidAt: string;
		method: string;
		amountIdr: number;
		notes: string | null;
	}>;
};

/** Bersihkan karakter di luar WinAnsi agar pdf-lib StandardFonts tidak gagal encode. */
function safeText(input: string): string {
	return input.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

export async function buatInvoicePdf(data: InvoicePdfData): Promise<Uint8Array> {
	const pdfDoc = await PDFDocument.create();
	const page = pdfDoc.addPage([595.28, 841.89]); // A4
	const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
	const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

	const margin = 48;
	const pageWidth = 595.28;
	const rightX = pageWidth - margin;

	const teal = rgb(0.06, 0.46, 0.43);
	const darkText = rgb(0.08, 0.12, 0.18);
	const mutedText = rgb(0.38, 0.45, 0.54);
	const border = rgb(0.84, 0.88, 0.92);
	const lightBg = rgb(0.96, 0.98, 0.99);

	let y = 792;

	// Header Brand
	page.drawText(safeText(data.billingProfile.companyName), {
		x: margin,
		y,
		size: 18,
		font: fontBold,
		color: teal
	});
	y -= 16;
	page.drawText(safeText(data.billingProfile.tagline), {
		x: margin,
		y,
		size: 9.5,
		font: fontRegular,
		color: mutedText
	});
	y -= 13;
	page.drawText(
		safeText(`Kontak: ${data.billingProfile.phone} | ${data.billingProfile.email}`),
		{
			x: margin,
			y,
			size: 9,
			font: fontRegular,
			color: mutedText
		}
	);

	// Judul Dokumen di Kanan Atas
	const docTitle =
		data.status === 'lunas'
			? 'KUITANSI LUNAS'
			: data.status === 'batal'
				? 'INVOICE BATAL'
				: 'INVOICE TAGIHAN';
	const titleWidth = fontBold.widthOfTextAtSize(docTitle, 16);
	page.drawText(docTitle, {
		x: rightX - titleWidth,
		y: 792,
		size: 16,
		font: fontBold,
		color: darkText
	});

	const invNumText = safeText(data.invoiceNumber);
	const invNumWidth = fontBold.widthOfTextAtSize(invNumText, 11);
	page.drawText(invNumText, {
		x: rightX - invNumWidth,
		y: 774,
		size: 11,
		font: fontBold,
		color: teal
	});

	y -= 16;
	page.drawLine({
		start: { x: margin, y },
		end: { x: rightX, y },
		thickness: 1,
		color: border
	});

	// Blok Kepada & Info Tagihan
	y -= 24;
	page.drawText('DITAGIHKAN KEPADA:', {
		x: margin,
		y,
		size: 8.5,
		font: fontBold,
		color: mutedText
	});
	page.drawText('DETAIL DOKUMEN:', {
		x: 340,
		y,
		size: 8.5,
		font: fontBold,
		color: mutedText
	});

	y -= 16;
	page.drawText(safeText(data.client.name), {
		x: margin,
		y,
		size: 12,
		font: fontBold,
		color: darkText
	});
	page.drawText(safeText(`Tanggal Cetak  : ${data.issuedDate}`), {
		x: 340,
		y,
		size: 9.5,
		font: fontRegular,
		color: darkText
	});

	y -= 15;
	if (data.client.picName) {
		page.drawText(safeText(`PIC: ${data.client.picName}${data.client.picWa ? ` (${data.client.picWa})` : ''}`), {
			x: margin,
			y,
			size: 9.5,
			font: fontRegular,
			color: darkText
		});
	}
	page.drawText(safeText(`Jatuh Tempo    : ${data.dueDate}`), {
		x: 340,
		y,
		size: 9.5,
		font: fontRegular,
		color: darkText
	});

	y -= 15;
	if (data.client.city || data.client.address) {
		page.drawText(
			safeText([data.client.address, data.client.city].filter(Boolean).join(', ').slice(0, 55)),
			{
				x: margin,
				y,
				size: 9,
				font: fontRegular,
				color: mutedText
			}
		);
	}
	const statusLabel =
		data.status === 'lunas'
			? 'LUNAS'
			: data.status === 'sebagian'
				? 'DP / SEBAGIAN'
				: data.status === 'batal'
					? 'DIBATALKAN'
					: 'BELUM BAYAR';
	page.drawText(safeText(`Status         : ${statusLabel}`), {
		x: 340,
		y,
		size: 9.5,
		font: fontBold,
		color: teal
	});

	// Tabel Rincian Tagihan
	y -= 32;
	page.drawRectangle({
		x: margin,
		y: y - 6,
		width: rightX - margin,
		height: 24,
		color: lightBg,
		borderColor: border,
		borderWidth: 1
	});
	page.drawText('DESKRIPSI TAGIHAN', {
		x: margin + 10,
		y: y + 2,
		size: 9,
		font: fontBold,
		color: darkText
	});
	const nomLabel = 'NOMINAL';
	page.drawText(nomLabel, {
		x: rightX - 10 - fontBold.widthOfTextAtSize(nomLabel, 9),
		y: y + 2,
		size: 9,
		font: fontBold,
		color: darkText
	});

	y -= 28;
	const descText = data.productName
		? `Lisensi & Layanan ${data.productName}`
		: 'Layanan Perangkat Lunak Kemal Office Studio';
	page.drawText(safeText(descText), {
		x: margin + 10,
		y,
		size: 10.5,
		font: fontBold,
		color: darkText
	});
	const totalStr = safeText(formatRupiah(data.amountIdr));
	page.drawText(totalStr, {
		x: rightX - 10 - fontBold.widthOfTextAtSize(totalStr, 10.5),
		y,
		size: 10.5,
		font: fontBold,
		color: darkText
	});

	if (data.notes) {
		y -= 15;
		page.drawText(safeText(`Catatan: ${data.notes.slice(0, 80)}`), {
			x: margin + 10,
			y,
			size: 9,
			font: fontRegular,
			color: mutedText
		});
	}

	y -= 18;
	page.drawLine({
		start: { x: margin, y },
		end: { x: rightX, y },
		thickness: 0.8,
		color: border
	});

	// Ringkasan Total / Terbayar / Sisa
	const remaining = Math.max(0, data.amountIdr - data.paidIdr);
	const summaryRows: Array<[string, string, boolean]> = [
		['Total Tagihan', formatRupiah(data.amountIdr), false],
		['Sudah Dibayar', formatRupiah(data.paidIdr), false],
		['Sisa Tagihan', formatRupiah(remaining), true]
	];

	for (const [label, val, isBoldRow] of summaryRows) {
		y -= 20;
		const f = isBoldRow ? fontBold : fontRegular;
		const sz = isBoldRow ? 11 : 10;
		page.drawText(label, {
			x: 330,
			y,
			size: sz,
			font: f,
			color: isBoldRow ? darkText : mutedText
		});
		const safeVal = safeText(val);
		page.drawText(safeVal, {
			x: rightX - 10 - f.widthOfTextAtSize(safeVal, sz),
			y,
			size: sz,
			font: f,
			color: isBoldRow ? teal : darkText
		});
	}

	// Riwayat Pembayaran
	if (data.payments.length > 0) {
		y -= 34;
		page.drawText('RIWAYAT PEMBAYARAN:', {
			x: margin,
			y,
			size: 9,
			font: fontBold,
			color: darkText
		});
		y -= 14;
		for (const p of data.payments.slice(0, 8)) {
			const line = `${p.paidAt} | ${p.method}${p.notes ? ` (${p.notes.slice(0, 35)})` : ''}`;
			page.drawText(safeText(line), {
				x: margin,
				y,
				size: 9,
				font: fontRegular,
				color: mutedText
			});
			const pAmt = safeText(formatRupiah(p.amountIdr));
			page.drawText(pAmt, {
				x: rightX - 10 - fontRegular.widthOfTextAtSize(pAmt, 9),
				y,
				size: 9,
				font: fontRegular,
				color: darkText
			});
			y -= 14;
		}
	}

	// Info Rekening & Footer
	y = Math.min(y - 36, 175);
	page.drawRectangle({
		x: margin,
		y: y - 44,
		width: rightX - margin,
		height: 60,
		color: lightBg,
		borderColor: border,
		borderWidth: 1
	});
	page.drawText('INFORMASI PEMBAYARAN:', {
		x: margin + 12,
		y,
		size: 9,
		font: fontBold,
		color: darkText
	});
	page.drawText(safeText(data.billingProfile.bankInfo), {
		x: margin + 12,
		y: y - 16,
		size: 9.5,
		font: fontRegular,
		color: darkText
	});
	page.drawText(safeText(data.billingProfile.footerNote), {
		x: margin + 12,
		y: y - 32,
		size: 8.5,
		font: fontRegular,
		color: mutedText
	});

	return pdfDoc.save();
}

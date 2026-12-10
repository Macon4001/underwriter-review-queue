import PDFDocument from "pdfkit";

export interface FormLine {
  label: string;
  answer: string;
}

/**
 * Render a simple filled-in form: a title, a subtitle, then one
 * "Label: Answer" line per question. Used by the seed script and by the
 * demo "contradicting questionnaire" generator.
 */
export function renderFormPdf(title: string, subtitle: string, lines: FormLine[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: title } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.font("Helvetica-Bold").fontSize(16).text(title);
    doc.moveDown(0.3);
    doc.font("Helvetica").fontSize(10).fillColor("#555555").text(subtitle);
    doc.moveDown(1.2);
    doc.fillColor("#000000").fontSize(11);

    for (const { label, answer } of lines) {
      doc.font("Helvetica").text(`${label}: `, { continued: true });
      doc.font("Helvetica-Bold").text(answer);
      doc.moveDown(0.5);
    }

    doc.moveDown(1.5);
    doc
      .font("Helvetica-Oblique")
      .fontSize(8)
      .fillColor("#777777")
      .text("Practice data generated for a demo. Not a real proposal or insurer document.");
    doc.end();
  });
}

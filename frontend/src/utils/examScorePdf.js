import pdfMake from 'pdfmake/build/pdfmake.js';
import fonts from 'pdfmake/build/vfs_fonts.js';

pdfMake.addVirtualFileSystem(fonts);

export function createScorePdf(title, className, rows) {
  const subtitle = [title, className].filter(Boolean).join('  ·  ');
  const heading = 'Tổng hợp điểm và nhận xét';
  return pdfMake.createPdf({
    info: { title: heading + ' - ' + subtitle },
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 44],
    defaultStyle: { fontSize: 10.5, color: '#1e293b', lineHeight: 1.2 },
    footer: (page, count) => ({
      text: `Trang ${page} / ${count}`, alignment: 'right', margin: [0, 12, 36, 0],
      fontSize: 9, color: '#475569',
    }),
    content: [
      { text: heading, bold: true, fontSize: 19, color: '#1e3a8a' },
      { text: subtitle, margin: [0, 4, 0, 14], fontSize: 12 },
      {
        table: {
          headerRows: 1,
          widths: [126, 66, '*'],
          body: [
            ['Tên', 'Điểm', 'Nhận xét'].map((text, index) => ({
              text, bold: true, color: 'white', fillColor: '#1e40af',
              alignment: index === 1 ? 'center' : 'left',
            })),
            ...rows.map(({ name, score, note }) => [
              { text: name, bold: true }, { text: score, alignment: 'center' }, { text: note },
            ]),
          ],
        },
        layout: {
          hLineWidth: () => 0.5, vLineWidth: () => 0.5,
          hLineColor: () => '#cbd5e1', vLineColor: () => '#cbd5e1',
          paddingTop: () => 6, paddingBottom: () => 6,
          paddingLeft: () => 7, paddingRight: () => 7,
          fillColor: index => index > 0 && index % 2 === 0 ? '#f1f5f9' : null,
        },
      },
    ],
  });
}

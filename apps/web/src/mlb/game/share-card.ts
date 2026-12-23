import type { ShareResult } from './share-result';

// Fixed-resolution artwork, independent of the preview's viewport and device scale.
export function drawCard(canvas: HTMLCanvasElement, result: ShareResult) {
  canvas.width = 960;
  canvas.height = 1120;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const c = context;
  const ink = '#133e34',
    cream = '#faf7eb',
    gold = '#ffce84',
    rust = '#a44421',
    muted = '#54695e';
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    r = 0,
  ) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function text(
    value: string | number,
    x: number,
    y: number,
    size: number,
    color: string,
    weight = 650,
    align: CanvasTextAlign = 'left',
    width = 960,
  ) {
    c.font = weight + ' ' + size + 'px "Segoe UI",system-ui,sans-serif';
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(String(value), x, y, width);
  }
  box(0, 0, 960, 1120, cream);
  box(0, 0, 960, 318, ink);
  c.save();
  c.translate(42, 32);
  c.scale(1.32, 1.32);
  c.fillStyle = cream;
  c.fill(new Path2D('M1 1h38v24L20 41 1 25Z'));
  c.fillStyle = ink;
  c.fill(
    new Path2D('M10 9h10q12 0 12 10T20 29H10l2-5V14Zm8 5v10h2q6 0 6-5t-6-5Z'),
  );
  c.fillStyle = '#ee865c';
  c.fill(new Path2D('M16 32h8l-4 4Z'));
  c.restore();
  text('Draftory', 109, 56, 40, cream, 800);
  text(
    result.year + ' MLB   /   ' + (result.daily?.title ?? '162 GAMES'),
    918,
    57,
    result.daily ? 20 : 24,
    cream,
    700,
    'right',
  );
  box(44, 108, 872, 2, '#47695b');
  text(result.record, 40, 191, 106, cream, 800, 'left', 416);
  text(result.label, 46, 272, 30, gold, 700, 'left', 418);
  const metrics = [
    ['SCORED', result.scored],
    ['ALLOWED', result.allowed],
    ['DIFF', result.diff],
  ] as const;
  metrics.forEach(([k, v], i) => {
    const x = 543 + i * 147;
    text(v, x, 201, 46, cream, 700, 'center', 142);
    text(k, x, 254, 20, '#d4e0ce', 600, 'center');
  });
  box(0, 318, 960, 8, '#d16839');
  const mvp = result.highlights.find((a) => a.title === 'Team MVP');
  if (mvp) {
    box(0, 326, 960, 104, '#f5e4bc');
    text('TEAM MVP', 44, 378, 23, rust, 800);
    text(
      mvp.names.length === 1
        ? mvp.names[0]
        : 'Shared by ' + mvp.names.length + ' hitters',
      209,
      378,
      34,
      ink,
      800,
      'left',
      483,
    );
    text(mvp.value, 914, 378, 31, rust, 750, 'right', 205);
  }
  const cols = result.lineup[0].stats;
  const x = (index: number) => 882 - (cols.length - 1 - index) * 88;
  text('BATTING ORDER', 45, 479, 21, muted, 750);
  cols.forEach((stat, i) =>
    text(stat.key, x(i), 479, 22, muted, 750, 'center'),
  );
  box(44, 506, 872, 2, '#abb8a7');
  result.lineup.forEach((r, i) => {
    const y = 539 + i * 58;
    text(r.slot, 54, y, 22, muted, 600, 'center');
    box(81, y - 19, 60, 38, '#e0e9da', 7);
    text(r.position, 111, y, 21, ink, 800, 'center');
    text(r.name, 160, y, 29, ink, 650, 'left', x(0) - 220);
    r.stats.forEach((stat, j) => {
      if (stat.leader) box(x(j) - 39, y - 21, 78, 42, '#f8dfc9', 7);
      text(
        stat.value,
        x(j),
        y,
        26,
        stat.leader ? rust : ink,
        stat.leader ? 800 : 550,
        'center',
        74,
      );
    });
    if (i !== 8) box(44, y + 28, 872, 1, '#d9ddcd');
  });
  box(44, 1042, 872, 2, '#abb8a7');
  box(44, 1070, 23, 23, '#f8dfc9', 5);
  text('Team leaders', 79, 1082, 23, rust);
  text(result.spent + ' credits spent', 916, 1082, 23, muted, 600, 'right');
}

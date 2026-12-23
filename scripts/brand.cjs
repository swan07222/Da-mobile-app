// Run node scripts/brand.cjs after changing the company artwork. Native splash screens require
// flat PNGs. Leave room for the glow on both variants so the logo stays the same size at launch.
const path = require('node:path');
const Jimp = require('jimp-compact');
const asset = name => path.join(__dirname, '..', 'assets', name);
const night = 0x121314ff;

function glow(width, height, radius, halfLine = 0) {
  const layer = new Jimp(width, height, 0xf2d64b00);
  return layer.scan(0, 0, width, height, (x, y, i) => {
    const dx = Math.max(0, Math.abs(x - width / 2) - halfLine);
    const distance = Math.hypot(dx, y - height / 2);
    const t = Math.min(1, Math.max(0, (distance / radius - 0.18) / 0.82));
    layer.bitmap.data[i + 3] = Math.round(245 * (1 - t * t * (3 - 2 * t)));
  });
}

async function build() {
  const logo = await Jimp.read(asset('logo.png'));
  const name = await Jimp.read(asset('logo-wordmark.png'));
  const foreground = await Jimp.read(asset('android-icon-foreground.png'));
  const write = (image, file) => image.writeAsync(asset(file));
  await write(new Jimp(384, 384, 0).composite(logo, 64, 64), 'brand-light.png');
  await write(glow(384, 384, 192).composite(logo, 64, 64), 'brand-dark.png');
  await write(glow(580, 216, 108, 178).composite(name, 72, 44), 'wordmark-dark.png');
  const backdrop = radius => new Jimp(1024, 1024, night).composite(glow(1024, 1024, radius), 0, 0);
  await write(backdrop(510).composite(foreground.resize(1296, 1296), -136, -136), 'icon-dark.png');
  await write(backdrop(368).resize(432, 432), 'android-background-dark.png');
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

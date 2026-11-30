import sharp from 'sharp';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sizes = [72, 96, 128, 144, 152, 192, 384, 512];
const inputSVG = path.join(__dirname, '../client/public/favicon.svg');
const outputDir = path.join(__dirname, '../client/public');

async function generateIcons() {
  console.log('📱 Generating PWA icons...\n');

  for (const size of sizes) {
    const outputPath = path.join(outputDir, `icon-${size}x${size}.png`);

    try {
      // nosemgrep: kit.await-in-loop -- one icon at a time on purpose (dev script, keeps sharp's memory low)
      await sharp(inputSVG)
        .resize(size, size, {
          fit: 'contain',
          background: { r: 37, g: 99, b: 235, alpha: 1 } // #2563eb
        })
        .png()
        .toFile(outputPath);

      console.log(`✅ Generated ${size}x${size} icon`);
    } catch (error) {
      console.error("❌ Failed to generate icon:", `${size}x${size}`, error.message);
    }
  }

  console.log('\n🎉 All icons generated successfully!');
}

generateIcons();

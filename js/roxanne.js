// Roxanne — code-drawn cartoon heroine. Long flowing black hair, rosy cheeks,
// big smile, warm olive skin, straw sun hat, teal gardening dress. Drawn as
// layered vectors so she can be refined when the reference photo arrives.

const SKIN = '#e8b48c';
const SKIN_SHADE = '#d69a72';
const HAIR = '#1b1310';
const HAIR_SHINE = '#3a2c24';
const CHEEK = 'rgba(240,110,110,0.55)';
const DRESS = '#2e8b8b';
const DRESS_DARK = '#206969';
const APRON = '#f2e3c2';
const HAT = '#e6c26e';
const HAT_DARK = '#c9a24b';

// x,y = feet position. t drives animation. facing: 1 right, -1 left.
export function drawRoxanne(ctx, x, y, { t = 0, walking = false, facing = 1, tool = 'can', acting = false } = {}) {
  const bob = walking ? Math.sin(t * 10) * 2.5 : Math.sin(t * 2) * 1.2;
  const legSwing = walking ? Math.sin(t * 10) * 7 : 0;
  ctx.save();
  ctx.translate(x, y + bob * 0.2);

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(0, 2, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();

  ctx.scale(facing, 1);
  ctx.translate(0, -bob);

  // legs
  ctx.strokeStyle = SKIN_SHADE; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-5, -22); ctx.lineTo(-5 - legSwing * 0.5, -2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5, -22); ctx.lineTo(5 + legSwing * 0.5, -2); ctx.stroke();
  // shoes
  ctx.fillStyle = '#7a4a2b';
  ctx.beginPath(); ctx.ellipse(-5 - legSwing * 0.5 + 2, -1, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(5 + legSwing * 0.5 + 2, -1, 5, 3, 0, 0, Math.PI * 2); ctx.fill();

  // hair behind body — long, flowing past the waist
  ctx.fillStyle = HAIR;
  ctx.beginPath();
  ctx.moveTo(-12, -62);
  ctx.bezierCurveTo(-20, -50, -19 - Math.sin(t * 3) * 1.5, -30, -14, -14);
  ctx.quadraticCurveTo(-8, -10, -4, -16);
  ctx.lineTo(-4, -50);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(12, -62);
  ctx.bezierCurveTo(19, -50, 17 + Math.sin(t * 3 + 1) * 1.5, -32, 13, -16);
  ctx.quadraticCurveTo(8, -11, 4, -18);
  ctx.lineTo(4, -50);
  ctx.closePath(); ctx.fill();

  // dress (A-line)
  ctx.fillStyle = DRESS;
  ctx.beginPath();
  ctx.moveTo(-8, -46);
  ctx.quadraticCurveTo(-16, -26, -13, -18);
  ctx.lineTo(13, -18);
  ctx.quadraticCurveTo(16, -26, 8, -46);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = DRESS_DARK;
  ctx.fillRect(-13, -20, 26, 3);
  // apron
  ctx.fillStyle = APRON;
  ctx.beginPath();
  ctx.moveTo(-6, -40); ctx.lineTo(6, -40);
  ctx.quadraticCurveTo(9, -28, 7, -20); ctx.lineTo(-7, -20);
  ctx.quadraticCurveTo(-9, -28, -6, -40);
  ctx.closePath(); ctx.fill();

  // arms
  ctx.strokeStyle = SKIN; ctx.lineWidth = 4.5;
  const armSwing = walking ? Math.sin(t * 10 + Math.PI) * 5 : 0;
  const actLift = acting ? Math.sin(t * 14) * 4 - 6 : 0;
  ctx.beginPath(); ctx.moveTo(-8, -44); ctx.quadraticCurveTo(-13, -36, -11 + armSwing * 0.3, -28); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -44); ctx.quadraticCurveTo(14, -38 + actLift, 15, -30 + actLift); ctx.stroke();

  // tool in the leading hand
  drawTool(ctx, 15, -30 + actLift, tool, t, acting);

  // head
  ctx.fillStyle = SKIN;
  ctx.beginPath(); ctx.arc(0, -56, 11.5, 0, Math.PI * 2); ctx.fill();
  // hair top + side sweep under the hat
  ctx.fillStyle = HAIR;
  ctx.beginPath(); ctx.arc(0, -58, 11.8, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-9, -56, 3.5, 7, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = HAIR_SHINE;
  ctx.beginPath(); ctx.ellipse(-4, -64, 5, 2, -0.4, 0, Math.PI * 2); ctx.fill();

  // face: strong brows, warm eyes, rosy cheeks, big smile
  ctx.fillStyle = CHEEK;
  ctx.beginPath(); ctx.ellipse(-5.5, -52.5, 2.6, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(6.5, -52.5, 2.6, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = HAIR; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-6.5, -59.5); ctx.quadraticCurveTo(-4, -61, -1.5, -59.8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2.5, -59.8); ctx.quadraticCurveTo(5, -61, 7.5, -59.5); ctx.stroke();
  ctx.fillStyle = '#241812';
  ctx.beginPath(); ctx.ellipse(-3.8, -56.5, 1.7, 2.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(4.6, -56.5, 1.7, 2.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(-3.2, -57.2, 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5.2, -57.2, 0.6, 0, Math.PI * 2); ctx.fill();
  // nose
  ctx.strokeStyle = SKIN_SHADE; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0.6, -55); ctx.quadraticCurveTo(1.8, -53.5, 0.6, -52.4); ctx.stroke();
  // big smile
  ctx.strokeStyle = '#8c3b2e'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-4.5, -50.5); ctx.quadraticCurveTo(0.5, -46, 5.5, -50.5); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(-3.5, -50.2); ctx.quadraticCurveTo(0.5, -47.5, 4.5, -50.2);
  ctx.quadraticCurveTo(0.5, -49, -3.5, -50.2); ctx.closePath(); ctx.fill();

  // straw sun hat
  ctx.fillStyle = HAT;
  ctx.beginPath(); ctx.ellipse(0, -65, 17, 5, -0.06, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = HAT_DARK;
  ctx.beginPath(); ctx.ellipse(0, -65.5, 17, 4.6, -0.06, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = HAT;
  ctx.beginPath(); ctx.ellipse(0, -68, 9, 5.5, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b0483f';
  ctx.fillRect(-9, -67.5, 18, 2.4); // ribbon

  ctx.restore();
}

function drawTool(ctx, x, y, tool, t, acting) {
  ctx.save();
  ctx.translate(x, y);
  if (tool === 'can') {
    if (acting) ctx.rotate(-0.7 + Math.sin(t * 12) * 0.06);
    ctx.fillStyle = '#5f87a8';
    ctx.beginPath(); ctx.roundRect(-2, -2, 12, 9, 2); ctx.fill();
    ctx.strokeStyle = '#5f87a8'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(17, -5); ctx.stroke(); // spout
    ctx.beginPath(); ctx.arc(4, -3, 4, Math.PI, Math.PI * 2); ctx.stroke(); // handle
    ctx.fillStyle = '#7ea6c4';
    ctx.beginPath(); ctx.arc(17.5, -5.5, 2.2, 0, Math.PI * 2); ctx.fill(); // rose
  } else if (tool === 'shears') {
    const snip = acting ? Math.abs(Math.sin(t * 16)) * 0.5 : 0.18;
    ctx.strokeStyle = '#9aa3ab'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(11, -6 - snip * 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(11, -1 + snip * 8); ctx.stroke();
    ctx.strokeStyle = '#c25b4e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-6, 4); ctx.stroke();
  } else if (tool === 'spray') {
    ctx.fillStyle = '#7cb342';
    ctx.beginPath(); ctx.roundRect(0, -4, 7, 12, 2); ctx.fill();
    ctx.fillStyle = '#558b2f';
    ctx.fillRect(1, -8, 5, 5);
    ctx.strokeStyle = '#558b2f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(11, -6); ctx.stroke();
    if (acting) {
      ctx.fillStyle = 'rgba(180,230,150,0.7)';
      for (let i = 0; i < 3; i++) {
        const d = 6 + i * 5 + (t * 40 % 5);
        ctx.beginPath(); ctx.arc(11 + d, -6 + Math.sin(t * 9 + i) * 3, 2 - i * 0.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (tool === 'basket') {
    ctx.strokeStyle = '#a97b3f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(5, -4, 5, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#c99a5b';
    ctx.beginPath(); ctx.moveTo(-1, -4); ctx.lineTo(11, -4); ctx.lineTo(8.5, 4); ctx.lineTo(1.5, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e5707a';
    ctx.beginPath(); ctx.arc(3, -5, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2d049';
    ctx.beginPath(); ctx.arc(7, -6, 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

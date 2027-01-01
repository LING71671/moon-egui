// MoonBit moon-egui High-Performance Million-Node Canvas Host Adapter
(function () {
  const canvas = document.getElementById('moon-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: false });
  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = window.devicePixelRatio || 1;

  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = false;
    if ('webkitImageSmoothingEnabled' in ctx) ctx.webkitImageSmoothingEnabled = false;
    if ('mozImageSmoothingEnabled' in ctx) ctx.mozImageSmoothingEnabled = false;
    if ('msImageSmoothingEnabled' in ctx) ctx.msImageSmoothingEnabled = false;
  }

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  let mouseX = -100;
  let mouseY = -100;
  let isMouseDown = false;

  let lastX = 0;
  let lastY = 0;
  let panDx = 0;
  let panDy = 0;
  let zoomFactor = 1.0;
  const initialModeAttr = canvas.getAttribute('data-initial-mode');
  let requestedMode = initialModeAttr !== null ? parseInt(initialModeAttr, 10) : -1;

  // Mouse / Pointer Event Listeners
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    const currentY = e.clientY - rect.top;

    if (isMouseDown) {
      // Pan drag delta
      panDx += (currentX - lastX);
      panDy += (currentY - lastY);
    }

    mouseX = currentX;
    mouseY = currentY;
    lastX = currentX;
    lastY = currentY;

    updateCursorHud();
  }, { passive: true });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      isMouseDown = true;
      const rect = canvas.getBoundingClientRect();
      lastX = e.clientX - rect.left;
      lastY = e.clientY - rect.top;
      updateCursorHud();
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
      isMouseDown = false;
      updateCursorHud();
    }
  });

  canvas.addEventListener('mouseleave', () => {
    mouseX = -100;
    mouseY = -100;
    isMouseDown = false;
    updateCursorHud();
  });

  // Keyboard / Text Input -> forwarded to the engine as primitives. Named keys
  // become key events, printable characters become text input; the engine side
  // (host_input.mbt) decides how to interpret them.
  let pendingText = '';
  let keysPressed = [];
  let keysReleased = [];
  let modFlags = 0; // bit0 ctrl, bit1 shift, bit2 alt, bit3 meta

  window.addEventListener('keydown', (e) => {
    if (e.metaKey) modFlags |= 8;
    if (e.ctrlKey) modFlags |= 1;
    if (e.altKey) modFlags |= 4;
    if (e.shiftKey) modFlags |= 2;

    // Space is both a widget activation key and printable text.
    if (e.key === ' ' && !e.isComposing) keysPressed.push(e.key);
    if (e.key.length > 1) {
      keysPressed.push(e.key);
      // Keys the UI consumes: keep them from scrolling the page or re-triggering
      // the toolbar buttons.
      if (['Tab', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].indexOf(e.key) >= 0) {
        e.preventDefault();
      }
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      // Printable character, delivered through the text channel
      pendingText += e.key;
      if (e.key === ' ') e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('keyup', (e) => {
    if (e.key.length > 1 || e.key === ' ') {
      keysReleased.push(e.key);
    }
  });

  // Wheel Zoom Listener
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      zoomFactor *= 1.15;
    } else {
      zoomFactor *= 0.87;
    }
  }, { passive: false });

  // Expose global mode switcher helper for external UI buttons
  window.switchBenchmarkMode = function (modeIndex) {
    requestedMode = modeIndex;
  };

  window.triggerBenchmarkAction = function (action) {
    if (action === 'fit') requestedMode = 3;
    else if (action === 'scale100') requestedMode = 4;
    else if (action === 'center') requestedMode = 5;
    else if (action === 'drag') requestedMode = 6;
    else if (action === 'pan' || action === 'move') requestedMode = 7;
    else if (action === 'panel') requestedMode = 8;
    else if (action === 'pulse') requestedMode = 1;
    else if (action === 'repel') requestedMode = 2;
    else if (action === '128') requestedMode = 128;
    else if (action === '256') requestedMode = 256;
    else if (action === '512') requestedMode = 512;
    else if (action === '1024') requestedMode = 1024;
  };

  function updateCursorHud() {
    const coordsEl = document.getElementById('telemetry-coords');
    if (coordsEl) {
      coordsEl.textContent = `(${Math.max(0, Math.round(mouseX))}, ${Math.max(0, Math.round(mouseY))})`;
    }
    const stateEl = document.getElementById('telemetry-down');
    if (stateEl) {
      const mode = isMouseDown
        ? T('拖拽中', 'Dragging')
        : (mouseX >= 0 && mouseY >= 0 ? T('悬停', 'Hover') : T('就绪', 'Ready'));
      stateEl.textContent = mode;
      stateEl.className = isMouseDown ? 'status-val status-pressed' : (mouseX >= 0 && mouseY >= 0 ? 'status-val status-hover' : 'status-val');
    }
  }

  // Retrieve step function
  function getStepFn() {
    if (typeof window.moon_step === 'function') return window.moon_step;
    if (typeof globalThis.moon_step === 'function') return globalThis.moon_step;
    for (const key of Object.getOwnPropertyNames(window)) {
      if (key.endsWith('4step') || key.includes('canvas4step')) {
        const fn = window[key];
        if (typeof fn === 'function') {
          window.moon_step = fn;
          return fn;
        }
      }
    }
    for (const key of Object.getOwnPropertyNames(window)) {
      if (key.includes('step') && !key.includes('ruler') && typeof window[key] === 'function') {
        window.moon_step = window[key];
        return window[key];
      }
    }
    return null;
  }

  // Retrieve MoonBit internal BenchmarkState instance
  function getMoonState() {
    if (window.moon_state) return window.moon_state;
    for (const key of Object.getOwnPropertyNames(window)) {
      if (key.includes('get__state')) {
        try {
          window.moon_state = window[key]();
          return window.moon_state;
        } catch (e) {}
      }
    }
    return null;
  }

  // Pre-cached canvas state to prevent browser string recalculations
  let cachedFillStyle = '';
  let cachedStrokeStyle = '';
  let cachedLineWidth = -1;
  let cachedFont = '';

  const colorMap = new Map();
  function getColorStr(color) {
    if (!color) return '#000000';
    const key = (color.r << 24) | (color.g << 16) | (color.b << 8) | color.a;
    let s = colorMap.get(key);
    if (!s) {
      s = color.a === 255
        ? `rgb(${color.r},${color.g},${color.b})`
        : `rgba(${color.r},${color.g},${color.b},${(color.a / 255).toFixed(3)})`;
      colorMap.set(key, s);
    }
    return s;
  }

  const fontMap = new Map();
  function getFontStr(fontSize, fontFamily, fontWeight) {
    const weight = fontWeight || 500;
    const family = (fontFamily && fontFamily.length > 0)
      ? (fontFamily.includes('monospace') ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' : fontFamily)
      : '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const key = `${weight}_${fontSize}_${family}`;
    let f = fontMap.get(key);
    if (!f) {
      f = `${weight} ${fontSize}px ${family}`;
      fontMap.set(key, f);
    }
    return f;
  }

  function setFill(colorStr) {
    if (cachedFillStyle !== colorStr) {
      ctx.fillStyle = colorStr;
      cachedFillStyle = colorStr;
    }
  }

  function setStroke(colorStr, width) {
    if (cachedStrokeStyle !== colorStr) {
      ctx.strokeStyle = colorStr;
      cachedStrokeStyle = colorStr;
    }
    if (cachedLineWidth !== width) {
      ctx.lineWidth = width;
      cachedLineWidth = width;
    }
  }

  function setFont(fontStr) {
    if (cachedFont !== fontStr) {
      ctx.font = fontStr;
      cachedFont = fontStr;
    }
  }

  // Pre-bake Multi-Scale MoonBit Official Logo Matrix Texture Cache (128, 256, 512, 1024)
  const logoCanvases = new Map();
  let logoImg = new Image();
  let logoLoaded = false;
  logoImg.onload = () => {
    logoLoaded = true;
    logoCanvases.clear();
    bakeLogo(128);
    bakeLogo(256);
    bakeLogo(512);
    bakeLogo(1024);
  };
  logoImg.src = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfwAAAKMCAYAAAAOmApPAAAAAXNSR0IArs4c6QAAjE1JREFUeNrs0jFKA1EYhdGxEERdgSCa5E8iCBYGxQVoI1qmciG2M2+mcwUuwMpSJPPGIrWQdVi6BCM2Ymtn8By4xe2/AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADgX5sfltvtoIyXaM7aUX2eo7ruopp2/fry67ej5rSN8jgPmt3F5H69gBU23y83Zgflfh6kyXfzw/rqZ/Ozfjp57jV7TzvlZgGwavLR3VYeVhdt1Lc50kOOtMiR3nOk5S/2kQfpLUf1miM9dpGqLqppHte9Av6IZbFcm43rcY7q5pOd+3dtIozjOP6I4o9FKh1ELCXNfS+mdHBSEEXFSVxd3FwdBMVJBPHu8yStUwd1UVDchCiKIsnzvSQERMRFxEUQ1EmH6CBUKNTSRKWh+AO1Mbn2gXxe8P4PvnzvnrvjVDClgnsq9pkKmipod9kHFTxNxN5IBGeq2cK+slzaYIiIfFGaiNYvXuBRVMFjFXxRQTvFmiq25EKcqOSjjCFaQZqL8k5wWgUPlm5k02tWBfUktOeTAHtLprTWEBGtpO+LJ8naI50T/CcVtFet0L5QwdlqNho1RCmohnZcA1gVvF7VWRc0NcRVDQv726a9xhARpUV32LFE4otLjyz9qqUBHmkQH29koo2GqAdliTa7ACc7j+jbHvY2EZyrjRW3GiKifqkI9miIuypY8HT5/ZQTfFSxF2r5yWFD1N2FfkQlnlbBjK/z/UtzGtqbTjBhiIj+l8sVdqug7umiW04zGsaFRiYaMkR/4caL25zEV1Qw5+ks/6uWCu5oLsobIqLlWvzyGLdV0PJ0uXV94k9Ce6pxMFpniH7wZGR6U+f9/Gdf57fL5lXstXqusN0QEf1JIxMNdU45854usx6zzytZ7DJE37jAHlbBGz9ntedmE0HM71mI6DcujI+q4L2ny6ufLSSCy/zZyeCq5SeHNcQtT+ezrznBq0RwwBARlSUacYL7vi6sFHvpcthpaKBoYA+p4J2nM5nm+/3rD0enthgiGkwa4JjKV/buPsivqr7j+FeepShItVhUyO753g2ylEGhaGUogRGlWCm0WDuCLQydyNBWrIbSok7v+Z4lRIoUELShVhhGqF3AmRCye75nE9eGJx1jKQIDFIYC8tS0AQMGSEhC58ZMx9AkJPk9fc+5n9fM+//fnIeb/f1y77nyvNGLVD96RV34C4LiNWdHKPu5uTxp0qN+2hzpSwDQHs259onDdUYvSn0vOrkGx5iWK47W+6qTKavrr8+tT+zn4QZWgBaILKPK8oDRi9EA83fgEJPypOFQKct/2FxzA8zJUtzJD1CwWPmPZXSgyCB6BC/oKUcaHjsisvy30bVmoWeTk6MIAMqiTuYoy1qjFx47OXlaXX0IQdai88fij9ttarWyP4sAIH8b3mbH8k9GLzZWW5Gq+jCCLE2x/6iyvGx0bRnNz8ULeQAy1rybHjcr7XDLcT55fiY5zFKWVUbXlPHCt5cdPn9XAoC8NM/cKvs7bF5YsumZ6GomyIJW8gFl+bnRtZRLEziUCiAjzd3myvLvRi8oufXwBM99B4Fp0dWsLMuNrqG8crJ0wcyvvIUAwLbm5Dw8htT1foBvPXY1f5Apy8NG106m+bumhuftTQBgU3PhwzP2vSp8h8Cc5qbUWPnbbK6ZzHOyFH/oApiz8f/sq3CP2YtHEYW/JDBFnVxuc60UU2r+qCIAsKH56U3Z/9DoBaOk1uLNY3ZE9p82uk5K6xb8ow9gwMbn7JcYvVCUl5Onm9erEgzU4uF6BHfk97PwbTynDzBAzQZsNqLNC0S5RZYFuPh1qPM/cpdZXR8FdxEBwGA0G9DohaH8nMwmeB2s+9JLlZxBANBfyv40ZVlv9cLQgl6YGq4PIOirODJ2JN4JMdBWqwvHEQD0RxyRo5uNZ/SC0KYUP+33z8af8u8zuhba1M+aeygIAHorzaz3V5ZnjF4IWldiOZ2gL7SSL1ldBy3svunRei8CgJ5+w7nd6AWgrT2DE8l6T2eGIbwBz1phHL9wAfRIYvmazY3f8pxcTtBTynKL2flvcYnl8wQA3b9Jz+qmR/LqVBXeS9ATcSR82Oi8I5a1zT1FBADdsXikHlaWF4xueLTx2XyCrqup3glvfjTfE3G03pcAoDPTs+pdlOUHRjc6+qVw7G73qfN/YnW+0SbdRADQmchyodENjl5XrPxtBF2z7PD5uyrLo1bnG21aYvlTAoAdk1iOwSEjeTXF/qMEXZGq8Bmr84w22891pD6IAGD7NM+44ttNjvk7CLry7T6xPGZzjtGW8z8cp/GdCQC2XWR/pc0NjfB/+b2XKjnD6vyiN8jJHAKAbf8pH+fk51tkiQSd3Znv5EGr84vesJfScKgIALZu4f71nsryiNGNjLat9RNcH0ywQ5r7IIzOK9qOG1hrqnciANiyxP4Sq5sYbXuR/ZUEO0RZJq3OK9qOKvksAcDmpao+TFleNbuB0fb04vSMeh+C7RJdzcqyzuicou1rZXzvhb9OALCp5iUUeDFOYeEbznaLzl9mdj7RjnQ9AQDuSi69yPIQ3ia23fevPG91PtEOtT46fywBwC/cesBFb1OW5UY3LOokN/YhArwgqsUllvubcxUIAIiU5SqrmxV1mPP/QLBNIks0O4+oo6ILXyCAtmteq4ob9YruuekZ9R4EW7VkZOxdOEa66J6fHqnfTgBtpiwLjW5Q1KUS+08QbFWq5K+szh/qUk4uJ4C2is4fa3Zzom52I8FWKfsfGZ071L3W4AQ+aKUNx4dy+LHRjYm624t3vvvSNxNs1qKhsQNxlHQ7Sk5uJoC2SSynW92UqPtF9r9HsFmR5XNW5w11v+TkKAJoi+YRFbz6tmVV4VqCzUos02bnDXU/J0sJoC1iJWeb3YyoNzl5Gofw/H9Tw/P2VpY1ZucN9aTowgkEULrmES1ledLqRkS9a4rlfQSbUBdOtjpfqJf5HxFA6RKHP7O5AVHPq8J5BJtQ9l83O1+op8XKf4wASjXBV+yOb/etbiHBJpTDvUbnCuFbPsCOUyezbW481KeeI9jkHRJ4FW67Sxw+QgCl+cVz9/Kw1Y2H+lNzhCzBBsnJUVbnCfWtJQRQmsjyh0Y3HOpjieUYArwSGv1fcWTsSAIoSWT5N6sbDvUxJ7MJNlD2c83OE8LpewA7InH4iNXNhvqc8xcTbKAsN5qdJ9TP1ulIfRABlEBZ1OhGQ30usiwg2ECrcI/VeUL9LlxNALmb4PpgvBgE/VIPEFBz6qCyrDI6R6j/vYT35UP2tJL5RjcYGkxrpmfVu1DLNW/IMzo/aFA5mUMAuZqeUe+jLC+a3WBoIEVXM7WcVv54q/ODBtbj+GMYsqVO5hjdWGiApeFwIrWcspxjdX7Q4Jqswu8TQG42HLTj5D+tbiw0uFIVzqWWi85fZnV+0OBKLNMEkJvowglWNxUaeFdRy2kli4zODRps6ydnhpkEkBNlucnohkKDL1HL4ZhptKUS+0sIIBeLhy7cT1lWW91QaLAllseoxZYdPn9XZXnV6vyggbd8fLTejQByEDmcb3QjIRutm55R70Et1fxka3RekJES+08QgHXNgSKR5SGrGwkZydWHUEtpFX7X7LwgKykBWKfV2G8b3UDIUMn5U6ilEsvnrc4LMtO65nAmArAMJ+uhbSlyOJ9aKjn5htV5Qab6awKwaoKv2F1ZVhjdPMhU4ZvUUsqyxOacIEsllvsJwKrk/ClWNw8ylpOl1FLK8oTZeUGmSlV9GAFYlJzcbHXjIHM9Qy20cP96T7w9EuGZfMjaxhflvGJ14yB7TXD9VmqZyaH6UKvzgUz2VE31TgRgSaz8mUY3DLKak8OpZZTDqWbnA5ksOn8sAViSnNxqdcMgq/nTqGUSywU25wLZzX+dAKyYGp63N37OR9tbYvHUMonDdVbnA5nt2XEa35kALFD2pxndKMhw0YUbqGWU5U6r84HslliOIYBtgbvzkdGWUcvgnAq0g/09AQyaHvp3v6IsLxndJMh2K6lF4mi9r9F5QMZr+xsmwQh14WSrmwTZb9GM+p3UEpMsv2V1HpD9poblNwhgkCLLP1rdIMh+cUSOppaI7D9tdR5QFuFsfRic5lW4yvKU0c2BssifRS2hlR+zOQcoh2LlbyOAQYlcv9/q5kB5lNjPo5ZQDt+xOg8oi9Y294EQwCCkKnzZ6MZAuVTJd6kllMPdZucBZVGs5FMEMAjNT0xWNwbKpXAvtYSyvGhzDlBGXU8A/da8+ERZ1hrdFCifXm7Dy0GWjIy9y+j4o7x6trl3igD6Sdl/3OiGQJm1aGjsQCpcYjnG6vijvMLjedB30fnLrG4IlFmVP54Kp05mmx1/lFWR5XME0E/K4V6rGwJl1zlUOHX+YqNjj/LrFgLol8VDF+6nLOuNbgaUWdH5y6hwkWWB1fFH2bVyela9CwH0gzr5I6MbAeXZBBVOWR4wOvYow6Z47IME0A+R/ZVWNwLKskepYM23MWVZY3TsUY45mUMAG+AAEZRXa8dH692oUNHVbHTcUa616MAqGKAFM7/yFjx/j7rdBNcHU6HScDjR6rijbFtOAL2mlT/e6AZAGZc4nESFSlU41+q4o3xLw6EigF5S9rXVDYAyrgrnUaGU5Sqz446yLVVyBgH0krIkqxsAZVwl86lQ2DOoN4WrCaCXlGWFzcWPMu/7VKjE8pjRMUdZF35MAL2yeKQetrnwUQE9SQWanlHvoSzrjI45yrvVE3zF7gTQC8rhVKMLHxXQ9Gi9FxVGXX2I1fFG+ZeGx44ggF5QlousLnyUf6mqD6PCJOdPsTreKP9SFT5DAL2gTqasLnxUQM5/kgoTOZxvdrxRAeHGPegRZfkfm4seFZELX6TCKIdvmh1vVELLCKDbFs2o32l0waNCShyuo8Kok6VWxxsV0aqa6p0IoJviSPiw0QWPyulOKoyyPGN0rFEhRVczAeB4UJRZK6ggE1y/1eg4o4Iq+VhqGBDlcLXVBY/KKY7W+1IhmkemrI4zKqfEcgEBdJOyv8PqgkfllJwcRYVQ9qdZHWdUVNcTQDcpy/NGFzsqqJJeCJJYvNVxRiUV7iaAbll80NxftbnQUXn5uVSI6MINNscYFdYLBNAtWskHjC50VF43UiGUZZnRMUal5epfI4BuiJV8yuxCR2VVhXuoEMqy0uw4o7JyYx8igG7QSr5kdqGj0lr1Gr32JsocDqpC/SyxnE4A3aBVuNbqQkcF5sbeQ5mLI3K02fFFBRb+lgC6Qdn/q81FjorMheMoc8r+LLPji8qrCtcSQDcoyyNmFzoqrljJ2ZS5xH6e1fFF5RUrWUwA3aAsL1td6Ki8IstXKXNayXetji8qsgcIoFPTI/XbjS5wVG4LKXPK4V6jY4vKDM/iQ+cmh+pDjS5wVGpOHqSM1VTvhF/FUL9rXtZEAJ1Q53/H6gJHxbZmela9C2Vq0dDYgUbHFZXcSH0QAXQiVv5MswscFVvO7/jWyh9vdVxRwRXwdAsMWHThC2YXOCq2NBxOpEwpyzlWxxWVXDiVADqh7OfaXNyo5FIVzqVMqZPLrY4rKjgnswmgE8rharMLHJXcVZQpZZk0Oqao4BLLBQTQCWW5yeoCR0W3hDKlLI8aHVNUcIn9JQTQCWX5ntUFjoruCcrQ+Gi9m7KsNTqmqOASh28RQCeUw91WFzgquvUL96/3pMxMcH2w0fFEhZec3EwAnVCWB6wucFR2zaFPlJnE4SSr44kKr5JFBNAJZXnc7AJHhZffY0ZahfNsjiUqvVj52wigE8rynNUFjkov/A1lRiuZb3MsUQtaRgB4Ux7KsejkGsqMsnzf6nii4ruPADphdGGjdnQ7ZUZZnjQ6lqj8HicA/IOPMm05ZWR6tN7L6DiidoR/8KEzyvKK0cWNWtD0jHofykSq6sOsjiNqRfhJHzqjLD8zurhRC4ojY0dSJtT5T1odR9SKfkIAnVCW/zK6uFEr8qdRJtSFL9ocQ9SO/B0EgOfwUa4lFk+ZSByuszqOqPzwHD50LLI8ZHWBo/KLLtxAmVCWO62OI2pFEwTQCWX5idHFjdpRNoeJKMsKo2OI2tFCAuiEstxudHGjdrSSMjDBc99hdPxQe7qeADqhLJNGFzdqSWlmvT8Zl5wcZXX8UDtKTr5BAJ3QSv7Z6gJH7SixHEPGpUrOsDp+qC35uQTQicj+SpuLG7UmJ7PJOGU/1+z4oXbkZA4BdCKxeLMLHLUj5y8m45TlRrPjh1pRrPyZBNAJreSzVhc4akeRZQEZp1W4x+r4oXaUOJxEAJ2Ilf8Dqwt8AC1T9ncZ/WzFlljuJ8Neo9fepCyrrI5fqUWWBcryU6ufr99NDstvEkAnpnjsg1YXeJ97dYrlfTozDOHi3vdWj9P4zmSUurH3GB23knvy1gMuelvicJLRz9f3mnVIALiYdff/kVMVvmz2c5bazDBERqkLx5kdt0JLLKfTRonlX6x+zj62fny03o0AOjE9q95FWdYaXeT96pE7333pm2mj6Rn1HsryqNHPWmTRhRPIqFjJ2VbHrcz8Xc1/o9BGi4cu3A+nHMpTBNANyvKk0UXej9Zt7jlwdeFko5+3yKKTPyejIstXrY5bga1Lw2NH0OtEJ39s9PP2KX8XAeClIJ3mL93KuHzP5mcur8TyNTJKWRZaHbfSShy+tZXTDm+2+rnxkinIRnRyjdWF3uPua36+py1o7opVlvVGP3tpTZJR6uRBo2NWWi819xS9wfsMnjX62XtadF4IoBsih/OtLvQetjpy/X7aAtww1PceJYM23uOyxuiYFVViP4/egLL/uNXPv5n+l727jdGjquIAfmKCKAQiiGgK1nbnzC5arYn1nURjotEYjMFgCBoSE1Ssb6gR30Nmzl1aa9VAtcRG+AJEK0Rjpbs7d7ZLE1QEJVY/GBMkEIHaVlpbWteKbTfmPmxQml367LPz8r+z/1/y/8YH7uk8d3bu3Dm3shSaXylEVViSn76k7lrpw7i6xKs9BTuO7uQ44i7kIskUtF5dy/6dK7IX9fmKZTPoGPgNPuGbGHEjqBd6LUltLOwCXsCS7o2wY+lQxjV7lYAph9x7UevVrbjPS5/Ca7hC7feY46glJ/zqjWcKUYXLlkdBL/aqs3vncHbeAGehPwk6ns4EsXVoqfYF1Hp1Jok9Mq6bTh/gIeUI7JiqzYNCVCWvdh/oxV5ljvt09G0Dfpp1HeiYupPwmgVMOIMctl4dSfjkbsATDD+MOqZKk9qPhahKRZLfAHvBV5TwtCYD2jay4axC7QnUsXUj7mYB49WmMGvVjYRzFBbTVjl8zok6tqpSpu4aIZoP/1qeK25reG/P5V3gJHaPgPFqj8LWqwMpk/xSWYSw0bNI81+ijq+SJKNvFSLuRu43btddy7IzZJHCZiHeAGrNHgESrhn2Yag19y32j/DAJ9n5HT5V71iYd4Soal5tN+hFv5g8Nq7ZhRWuhFwFOs5OZFyzswXExMpsNWqdupBi2L1TKjI5ZK/xaodQxzp48l8LETvu9ZXp0Fynhi8aHgQdb/xJbI2A8Ooug61T/Jmqo59I1w4CC5uFhagOPskvR73wB8jxMAGwTnGlTPMrBIRX91XUOkWeGZ/am2r6N1sLOubBEupEVIdiVXZud/5CdmulJuG9o1f7A+a4407/TzRc8Yo1hdq2ml9Nrkcd+wJzIJPseUJUly7seC3VviYibEccZdztAsKr/QqzRlFnphi210pQ5x/kqW0BHf9CcpsQ1ckn9nHQi3+A427rnVTK1H6LWYOYk98vILza3zFrFHPcHdKA8G2/V7sTswbxdp6kjgnL+tEeFpPalnAjloYUiXsPbC3izUEBEA5yAa1PzDnR5HkJ4Rt9r/YL0FqcKvvD/78Q1c2n9jPQH8G8CS1Q57zZc9k3uoSzC6RlxfDoG1HrE29Ofl3Dm/68SexGIWrCpObvhv0hzJ3NbdzsgyLJ3wFak2hTJnaxnBo7T8aVY+WQS6UFszf9n4PWZa7M9FZCiJoSy/GTpebf7N3sW+TV7katT4wpU/uItKxUy1HrE2lukRY9sGbLaaW6W0Fr86wUaoUQNSmcYIX6g5jNTKH2OQEQel2D1ijS5OukZUXifoRZmyjzlB9xK6VlvY22mn8btEbPpFR7uxA1abaj3J9BfxT/RmrQEni1CdBaxZg7pWVe3S7Q2kSXsL9GgMwegnUCtF53C9HcluAu9MT+NqmjbxYwE0P2Bh60UlFS90dpmVc7AlufuHJ0anj0AgHjNX+fVzuM9hVDmEeEqC1lYtuBlnp/1zsIB1RkG4OQM91mh7FwgwKtS3wB3m1eqK3yag/h1Cr/gRC1aXIoW+7VDgDc7G9CPyYydBDjU341GVs5+gppSXiHilqXyDK9Y+X1LxVgod9CmdhPAWr1UO+kSKK2hY5PLd7I/jGRug9IJEq1n4BOvnElzd8lz4XdJvGT5N+SSMweunO0rU2N5dDo64UIRdg53ULnvDGfjL5cIjKZulcCbwiKKZ+UloQbFWhNYsrhncPZeRKRp5f48980/xmqu1qIkIRPWho8PWxfkdqHJFJe7TbQSTiaFEl+g7SkUNuGWpdokpiTCIW9Iz61zza1abNUy4UI0OyPId9U4w/gXz61jduXrz9HIlYkmXq1Y7CTcQxJbUxaUqr9CbYuceRg7L/h2Y2bt9T4O54pU/uSEKEr1T7q1aYrvPj/49XdHDYISkcUaj8EnYxjyV+kBeGUtWgPj0JJat+QjggtbsPZIhW/ptvPk/AoKuHmHLqRLXIz377QGje29/T9mLgoW8Ebx6JyLLRDlYaFjnCg9Ygl+7eNbDhLOubpvTn5TV7t0GKuaa+2Oba9DUTPKDR73ezS18E+L/rHe/996i7pTegdFiYI0Ek5ikyMuBE52VJsNhVRur5Mfe+F332hT/LLvbqthdoTfdZlb3gVumMoGxaiLgiteEMHvCK1T/R2Oae2pRe19T511xaav78cyZbJEhKaBIU2wKiTM3xSd4k0rEjs07D1wM8+v3rjmbKEhJW8UvMPerWv/G/eC/uc8iy8+gy9OXpNpIio+wrNvw86OcMn9DyXhpVq30OtB3wS+6IQES1Vs7t9j8JO0sCZ79AVHoIEmb13LcvOECKipSws8YFO0uiZkoZ5tYdBawGd3moMEdFSF/YuhB4DqJM1cB6VBt2xKnu+VzsOWgvk7A2b2YSIiERC5zjQyRo5M00uE/skezVoHaDDp3siov8ztiJ7GZ/yF56JldlqaUiZ5Jei1gE4e/h0T0R0kkLtO6CTNnDcZdKQQt2XMWuAmzJ11wgRET1bOBvcq02jTt6QSdzXpSGhvTNsHTCzm0/3RETzCIcDgU7ekCnV3SoN8Yndg1oHyCTuM0JERHzKryj3SkO82h7QGiDm8Z0rshcIERHxKb+iHJAGjGt2Nuj4UVdePiVERHTKz7/O92r/RJ3M0VKsys5tYDl/Der4AfPYuG46XYiI6NSKxDaATuZwmVB7i9SsTPMrUMePF7dWiIioP+O67iVe7QjmhI6VQvMrG/hk8jrU8YPlr6EjoRARUf+82nrQSR0raT7awCd5t8OOH+u7+6uFiIgWZsdF617s1Q6jTu44cVulZl7z+zHHDpTEHuHTPRHRgAq162EneJi4XQ2sthzEHDtOiiT/mBAR0WDCDnSv9iTqJA+SI3XvpwAdN1IefmDNltOEiIgG5xNzoJM8TKaGRy+QmpSJXYw6bpzkVwkRES3O9uXrz/Fqh/7L3t2FWFWFYRx/ETErMSq0L0tn9tqjNSJCV11EduGNROCVEARRYWWEVIREBGuvdRxNyUQyEeqiiAoDI2yOe+2UiS68iKALIYLIDA0rkj7MLD8qRoKs1Jk5Z+0979n7/4Pn/jznYl6emTln6/xBryOFcXdISYrU3ae1t5J8MbLEThUAACu/9CRupZSkMNl6tb115H4BAMRb+fwt/yJJsg0lftXxTrW9WfcAUD+s/AsnN+7dEj+Dv19rb/52DwA1xMq/aD6VElixU4JxJ5R2nuwcYN0DACu/6pws4/gM97XmKu3LugeAOuNz+RdOnlgjkYU0W6q1L+seAGoupFlL6RGY1BT9fplEFoxbpbUv6x4Aao6Vf8EHt6yWyPIk26y1L9+qBwANwHfsnzdbS/hI3rDSrpOWwrgHBQAgwsqftBQSWTDuc6VdWfcA0BSs/P8tz4MS0ehhC8ad0tqXJ+IBQEOMrnyel/+vnBmZZ6dLJLvn+/lKe7LuAaBpWPn/SWIXSiQh9Xep7cm6B4Bm2bNg6GpW/j8pkmy5RFIY94TWnpUncV+y7gHgIlj51SY3fk3E5+Bv09qTdQ8ADcTKPzf+ZYkkGLdXZ8fq1/2OQTtNAACTL5hsSO3BqPY4fRjx4B9S27PKJG6lAADGxsqvNEckgpFBO0NpP9Y9ADRdMG6d2sNRYdrGzpQuFaldrLUf6x4AGu7vlX9M7fGo7kjdKl0KSbZCbT/WPQCAle/+zFN3T/cH3z+jtV+FDyN6SAAAOrXN0Kymr/zCuEy6VBj/mtZ+FeUr1j0AKJcn7jmlR6SS5Il/I8JvSvZp7VdN/CMCANAtJHZ2MO4XnYekknwc4eAfVdqtihxqmy2XCABAv5C6jUqPSRX5qduHEintVUkK4x8VAEBv2NO39ppg3HGtR6XsDM+z10qHdht3m9ZeFeTw2ScOAgB6R27c80qPSunJB9ztnb9v2b1ae5WexD8mAIDeMrpyg3G/qj0upSZ7QDoU0qyls1Pp+XrfnE2XCgCg9wTjXlB6XEpNYbL1nb9n/i2tvUr+3P1qAQD0pvzmtdc1cuWnbmcXB/8Ttb3KyxHWPQD0uJBmW5QemRLj90uHmvnFRf5xAQD0tr0DrRuCcSd0HprScsKKndLJe6W0T5n5hnUPADWRm+xFpcemtAz3tebKBOVJdqfWPmUlT/yTAgCoh7axc4Jxv2k9OqUkzZbKBOWpe1htn3Ly7a7r7WUCAKiPYLKXlB6dsrKK7y4YI6l/SgAA9RKS1o3BuN/VHp/IyZNscwf/sLdLa58S8l1YtPFyAQDUT5G4bUqPT/ykblgmKCTuM7V9Iic3fo0AAOpp9B/ZGrTyD8gEjCyxU4NxJ5V2iZ3vRwbtDAEA1FdI3XalRyh2Tu8YtNNknPLEGqU9Soh/WgAA9Rbm+75g3Cmdhyhu2sbeIuNU9PtlWntEztG2sTMFAFB/wbhXlB6jqCmMv1vGqUj9aq09YqZI/bMCAGiGtvFJI1b+BD52FozbqrZHvPzwfv/6KwQA0BzBuFeVHqV4Sd32Cbwfhdoe0ZJZAQA0y55+OxCMO63zMEXLBzJOhXEHlXaIlR/fu2ndlQIAaJ5g/OtKj1OsHJZxGJlnpwfjzijtECdp1hIAQDOFAbug7oduPJ83D4ldqPX1R8rP+aC9SgAAzRVS96bSIxUlRWoXyxiKJFuu9fVHyjoBADTb6Lqt9cpPshUyhtz4NWpff/c51jZDswQAgGDc20qPVYSF7z4Kqdt+NsbvOH/cAa2vv+sk2QYBAGDU7j67KBj3h9qjRTrN8ZDY2QIAwDkr/x2lR4t0nGyTAAD+Yu/uXqSqwwCO/0xKhKDoQiokZM5z7GUrigwSArEX6KIgJIOyl9ukqy4CI4Lze84qRrClphSIodJFC0UGu3OeM6IkoUULUlIiFhGFmRVpksv6dmLQsHzBXd2dfWbm+4HvXzDM88ycmfM7+K+G6N18y++ojgzMyq4PAACczUQ/cbq8aKwluiIAAHA+Za13jtsFRmNpuLw5uzEAAHAhluqA0yVGo6wQ3dQ8PTAAAHC2+i3ZrCLVF0zip14XGY2pvy3VgVLyF5uvbQAAdKf+nuyqshYfNIl9Jrrb6dKi8Wu3Sexrvub9oX9qAAB0rkFZOc0kPmaiG030kNPFRBPfAUviO0US57P8AaBD/LvkS8k3mOhBpwuIJq/9Jrq6FJ2XheyKAABoH1WopjRqvfefOk5W/3S6aMhbif5QpvlrjVp2UwAA+NU8aMUkf8VEv3O7VKgdOnHqD39x4dA9714ZAAA+NH+LLRP90ESPOl0g1L79Wogu5b5+AGi9M7/NJ/F5k3yn00VBndWIia4v0+yuAACYeJZkM5q/s5roL04XA3V+WyzNH61CNSUAAMZX85JqkcS3TPSI0yVA3Vaaf1VKXMi/+wGARU9dUCn6jUn+BN/4AeASFLcuvYFFT23WUJHkjwQAwMVtn9k33ZL8VRM97HSoE12s+qBktwUAwPkPyynT+JSJ/uh0iBONpWOl6Kqts7JrAwDglIb03mcSdzgd3ESXXCH6m0m+mD/2Aehqjdrya0x0tYme8DqwicanuMOS7PYAAN3GkvxxE/3Z53AmmpBGStHYfDRzAIBO17zNzlL9yOlAJmpF39ZF5wYA6FT1NF9gon84HcJErey4SVzGw3kAdJStPdnVJvlap4OXaDIbKmt5GgCg3dVrem8husfpsCXy0F8mcVEAgHZlkr/EI2uJRltcwyV+AG3l9CX8fp9DlchxiW6zJJsRAMC7zbOzmkm+y+1AJfLfT2Wtd04AAK9K0Xkm+rvTIUrUTg0XqT4dAMCbQuKzJjridHgStWMnLc1fDgDgxemn2510OjSJ2r03edY+gEnVHEKW6AqnQ5Kok3qfI3kBTIr+0D+1lHyD0+FI1HEVosX2mX3TAwA0tWrZm+h6r4ORqIOrD8rKaQEAWrHsi0TfczoMibqhQS7vA2jFZfx1TocgUfeU6gBLH8CEMYlr3A5Aou7r4+aH8AAA48lElzgdekRdXFwTAGC8mMRF3GdP5LYlAQAulyX5A5ygR+S6kzxeF8BladT0DhM96HTIEdGZRuqicwMAjFXRk11nonudDjciOrtE9w1KNjMAwBgP1jG3g42ILlDcwe16AEbNJGY+h9m5bb5zebVt/qrq8wVrq6HnNhKNe188ua767OHV1ZY5b7h9H/yvNK4MAHAxxez8IRM97m2INXqWVV8+s6Ha8/rmat+mr6tDu/ZVRw8OV0ArnRg+Vh3ee6Dab7ur79/eVu1c/IHLDwL1NF8QgH/Yu5+XJuM4DuDfc+cudQp9nBqFRRB0iSAiymvQ1aBuUbfO23euLMJCMop+XPoBgRER5J5nrs3Z0oNiIxJktkltLHTLTec2nds7HqKTFVl+n80979cf8f3w+X5+Ef1OwOHcbtYB6+HBMhxujJ16gGhvAJl3cVRKZRDVo2qlisWPKcTvj2Li7FP49lyuh6Cf9rZ7dggiol8xN3fV+qEKd97B7MMxFFM5EG1F5fwKzF+o8TNPYDjcNT20wzv6RLSO0SK7apnNRy4+RzaSBFEjKSazmO7xwd/RU5uTus3yvCAi+skc5anFvL3R1o0Pl14iH0uDqJGtZguYuRnEmwPXrA76y0NNTocgIjLpmhywOthHLgygkFgAkZ2Ul0qI3gjAt9tj5Xx+iF/7RCSMJvdJKwP9yLF+pMMxENnZ8mwG412PLfzad50TRGRfr3Y6t+majFn1ff+pP4TK6hqI6Ievg1MIHuq1pGvfnMIRRGRPXk16rAj2oSN9yL5PgIjWK80tmTsm1Gf5mrwniMh+Btucu3RNllQ/MuZiknKOC3KI/qS6VsVM3zCMVqVjfBWfJvcLIrIXXZOP1K73lIjdDQNVENFfMvtb/Puuqgz6fkFE9uF1yA5dkxWV9frkiwiIaOMWp1JK6/reFlenICJ70DX5Wtkxm71XMB+Mgoj+XeHzN4wcvaUo6LsnOaZHZAN6S/dhlZfrFia+gIj+38p8Hm+P31Y0m+86LYiosema1FVl9pnROIho8xRTOTPTZ5ZPRBtjdugqqdm3ujE3NA0iUrOkJ3Dwuoos/4QgosZkaPKZioBvduMTkTrZyQR87Zu9jtc1LIio8Xibndp39u71N47qDAP4UYUqvlRq+wegKDvjiEYUNXwoVK0a1BtS1VaKUFUVgVRBRfuhtCqhpe0Hds4YCEap0pQSeqE0vSQFkWIgxDu7OE6dNEoa4oCNQ7hf4txEYIMJtuO196BXYqQIvCc7u88k50yenzQSAtvYO7vznNt7ThLoOfie+D/bZIgofwc37oU31gcCfYUiomJJwmgt/Oz6q9aZualZQ0Rnx9gt/ejQ71dEVBwf7JlfRz4oZHhR6oWJ6OxpnDxlhq/8PTLwG7XF5YsUERVDJYx+AJ+3X7fDENHZV3/qDVPtiZFz+XcoIiqGJNA7kWG/81t/Ms25eUNE58b+27Ygz8s/PLS8fIEiIr/VFutL0Hvkn9jHk++IzqXGuzNm6PLVuNLaIP62IiK/VQK9Ghn4ozc/Yojo3Jt4cATZkP+PIiJ/lVX5Y0mgDyEX6k1NnDCuk8WEL/1um9lzzfqPXAd6E3OsesBQ8ch9f2vXa2YhhzY9XbhjmpvzTamUQYX+zNCi8icVEfmpUoquRPbu95e3GJfJA19CvZ2/ZfjLa3MP/qmJutn34wcX/P9LMBGOBPrgsj4jDb0FyPtC1p4UrrLkyBPjyMV71ysi8lMliO7BbZ/ba6YPudu7f+2BXR39XWO/eBTZ85OfJeFzesODgZ8vGbVJX1dr4Mt/l0aB3J+iAPfyBxQR+Qc9nD+2st+4SkK7y6qDbgJewluC5sMhz8CHsL/2cu+SQLcd+OkljYSiOPhv2A58s5svuvNTioj8koT688jh/PqIm8feSm8N8fdJo6EDEjCn/xwG/lkir5/01pNAdxL4aUOvEPP689MNs/WyPsjnoBLq7ysi8kulFGlU2MvxnBD4OfL0od/qkge9hIDMpZ/pa2VOn4HvAcv0TZbAT4f4C3EvntMV0Gr9+G+KiPxSDfX/UYH/8j3DBir/oXzpvUmD4MNDwPI9toV8DHyHyf1LF0GiAj+9pBHhs8nxI6jRvKM8J5/IIzIPBzsZL9Rm6mDdOEbC3Bb2Eg6dNBRkioCBj4CvwEjn69GBn17SmPB6iH/71/6AGdYPyssUEflhIIxXoHr3u7/7VwODX5m90CXhcKaeovTmEb18aXhIeC90ScOCgQ8suUsCDQh86+V16d4Lq7eievm3KiLyQ6UUrSn6cL4EQIteWreL/VAPfAkfBj6yYZd/4Htdulff8wYq8KuKiPyQBNFuVOC/M3rYOEbCstuFd9LLt4UGAx8AUHIHCPu25//l8rp0rznXNIOfuwvxuT8hZb2KiNw2tKh8YRLoU4iwf/Kzq4w8RIByD9IMWgWA9AYZ+ADgkjvbYkv5nnZX+Nt+tvele3uv34CZx+/RlyoicltS6v0Cqnf/1HX/MA6SQLYENSSQGfgAgJI7/EI7+wJA70v3ZAoOsrNmGN+oiMhtSUmvRAX+86tqBib/+XsJWNTUgIQCAx8PMeSehrBM36DXB3hfuvfmthdR8/jrFRG5rVKKN6AC/3D/qHGQraQOVdonYcLAR8D3uGUkR+4davrg9IoN70v3Zo5Ogs7H1+OKiNyWBHoUtmBvzK8Fex2EqG0BGAMfAFByZ7kv8NGFQpTuDV66CvH5bzy0tPxxRURuGlpevkDOtUYF/uyJaZOJh4E/uKyPgY+GH1KXXrglZKGND+9L9/73zfsgn//aYn2JIiI31cL4YlTYSy/BQTLU3up3Ri4AlB4fAz/fkjvMEcb4HRzld/O6dG/khxt5kA5R0SVBfDXswJyvunlgjiVE0Sv+Gfj5VVk434s+0Jt4u03ys798DLRwL7pDEZGbqoH+NSrwd634i8mOgc/Ab+s192Ke/Fj1gDQ6vAt8qa6BLNwr6U2KiNyUhPqPsD30v/eAyYyBz8Bv7zX3Zph8aqIuv69XgS/vO8whOnpEEZGbkkAPoAJ/7w0bTGYMfAZ+htfcUluPdN5tovTKfTtQtfjHFRG5KQn0flTgj9yw0WTGwPc2JKzwge9djfvURF0qBby4l8DAN48uuesTiogA8IF/EvVB33Pt301mDHwGfnuvudNz9y3K9by5l6+swwV+JdBLFRG5pbK0/Gn5gBZ9Dt9Shy+9Q1T4SCkYAz+/wPdiG9vGO9PyPvBu0d4Ldw/iAr8UX6WIyC0DS+IlyMCXzTs649fGO9xpLwNc4Du/je0H2/16WZa3v7wF2MOPrlVE5JZKj/4SMvC3XfFbA4F/EDPwPSdD5IAd9pzZcU/m913yzE0Pw54D1TD+qSIit1SC6DvIwK8uiU2zMW8chBoGlge1LZAZ+Pk23DB76OP31Pf+rHyZjoM9BwIdKSJyS6Wkr0MGvlzvvf62cZD0+iz125DpAWkMMPDzD1gZ3s9ySp4lYCGn5nm9pW7qv19cg3sOhNFaRURuSUrxT9CBf3z4JeMg6YW1CgREIEvP87yr3QZAb2OLr9W33yfnt/ttx/x0w1R7YuBzIP6nIiK3JIG+FR34r/55p3GQDN3bVuoj6sEZ+ACAbWxtPWy514hd9ApzLK6QI62hU3slvVkRUbv8Dfyxlf0GKv+Fe+32viQsbGsBGPgAgJXxmAC2NzCcrxjIYuKhEQY+UdElJR2jA3/7V9w8MS+dx+9iWF9C3TZ/z8C3cGjhnIS23Mtuauu92BOgXc/+6nEDfQ6UdE0RkVuSQN+JDny5Th0/aTrk7N7m8tCXoGjRYDgv91+HwE/bIHvgMhogDcUsjQnv7tOOb9wL/fxXwmi7IiK3JKWoL4/AP/zYmHGQ9MI7LZeSHp5tSoCB7wZ5jdKGWbc18TKEL1/jfcmdzcyxSZOEmoFPVHSVUrQmj8AfvfkR4yoJbssDWx7+WYZzpfeXNdBtl21BmPwetu/1LmxyHOK3zOu33ZCS17QQJXcZ5u9BV7RbEVH7fB7S33rZ3WZ+ds44wDI0b63dloe9DPmmX4vqdXf6mnq5Xes5JiHcbeB7X3J3Jvt+JGsf2MMnKrwkiG/LK3yOJs8ZV7UxVJulV8fAd1i65W2Hge99yZ1NY3LG1D5zO/69GOonFBFl42NZXnpJz8FlGfZmt52Mx8D3gLV0zx743pfcZRjOR179iojckoT6przCp3bx7Wa2PmVcJqHfRdgz8D2Slu4hAl/+fRHsuvr+vN6L/1JE5JZqGN+YZwC9vn63cZ30/mTOvs1T2NItWhn4npLSvQyB733JXSuT40fyfC/er4jILQNhvCLPABpevtY059w8PW+h4E9XycslD3cZBpZ/lrl6CXoqhrR0L0vgpxUcRTF2S39+gV+K+hQRuaUW9F6eZ+DLdeRxN2vy6fyWlu61E/gyhVMk0nCRKbe8PvPVQP9cEZFbnuwpL8478Hd8/V7TnGsaIgh86Z6M7rRa4+F1yV0r47/ZbPL93EfXKCJyy9Ci8oV5B75cEw/vM0Tvs3dvMXFUYRzAJ774oo8mJhpjZbaoVdNE4wPWGBO10ZgYtfGaGmO8JDWNlxeTxuju7IJSqqCtCKlNW8VSaaWptrDDcodSEMpN5LIgl3ItdwpbWMryN99bDWpM05k5s/x/yffUPixncs6Z88053yHnRfqmUJQYsLS/h+4IbNGISD2mbsxYPeGXJ6VjJRIFETmr8e2j0ictnvC9t2lEpB5TN5rtWOWHdxeDiJwzUd4NG/r6olfzXqcRkXqCCf4jNgwCkkZ0dVUyIjeTDFvlI19ZP+F7/C0aEanJgvK6/1WKVNka+0TxrP2T07DlxV43ftKISE1B3XhBOqpd0fV5CERkn/HSMEyPYdeEv0sjIjUVbvDeZ+eEX7TRj4mybhCR9RaHZ1H24B7Y1scTfE9qRKSmAv3r603diNo56UuVs0j/FIjIOrHoCs4+ux829u3VAj3lJo2I1GXqvjrpsHZG1WP7INdzEpEFVoHWD0/A5n7drhGR2kzdSJcOa3fUb/8escXLIHvIvQZLYxdxsWMMUk52LNiOwdxz6M2sQmdKEf74+BQkmnceh0TjO0fR8NoPa6JpRx7k3+X/dvgK0ZNRjoFDdRg+0YLxsjBmGgex0DuJ5Vm1b0uMZ+G0EtjepxN8WRoRqc3U/dukwzoRjW/mcuf+NbJ6OQappCZ7JM7n1EMG/dYP8lH30kFUPJyxpsKaHRHalILKR/dCfoP8FqnHcP5IAyYrexAZmHbN5Upu0ptV7UhfDnqMVzQiUluB7r1VOqxT0fhWLlYuLYP+/0p9vusCRk62IrynBLLirnr8GxTdGZD2dFXIb5bPO5JN6EotxtCxJsy1jiC2xMzP1ejZW+HYsyzZGLhFIyL1FelGv5MDf92LB7E8uwj6O5n4ZpuHJPUul57IJixZNSs7gV+7Qk1+VG/NRMt7P0NWrJK1WBqfB/0zuaCq/dMCx55XUDe6NCJyB1P3ZTo9yJ95KgvyjXk9k2NUcqWw3OJW+/wBV67arQz5NNH87jH07a/BdF0/72gA5JOYvBg5+2w8RppGRO4Q1H3PqDCglz+Ujun6AawXkd5JyOq95f18+duVnWhVDckE1DydDdk8OHqqbd1lAeQFWfZHOP4sEgJJGhG5Q9km7w2mbiypMYgH0Jt9BojDa/QXR+cwlNcIOTJVnsQJ3qojn20f/YLh/BYsXYjfjJGciCh9IE2FNh/lhTlELmPqhqnSwN3weg6ikwtwM9mMKDvSO5NNVD+RqewkGc8hewE6jEKMF3fFRe0HSeHLaQfTo0gbe4xsjYjcxUzw71RtsC69fzfkGNdqzD3LfVlVSppeTh+E7on/DXZuCske/fbyIfR+Ww2pR+A2UzV98gKjVJuGdN9WjYjc5fTt3ptN3VhRcaCufe47yHEtVckxOTkSJbvoTY+akx1jbVRsyUDbrl8xXtKldBEo2ZsgdQwUbMNBpvOJXCqoG0FVB2e5eEe+fc+Hx6ECud+/+8sypurjJIrv/QzNO/Ig3/6XZy5BBdGpCMJflKJkc6qSbRZM8BkaEblTUPdtV3VAvnLil4F57vcR2E2qw/25r5KTfJyHHIc898aPGDre5Eh9CNl93xkw5SVE2TYydSNmJvo3aETkTicTU280dWNB0QFmTdS/elgqzlmajo1OLGDgcB1qtx1Qth0Y1kXormQpAS0rf2s3/a0CU2f7IKn70N3JyrbHFaV0izUicjdT9+eoOsj8W5Rs/ou9uwmNo4zjOP6I1WoRfKsiaZGa+c9GyEVp0eIpF0XQg3jwZlHwotgK4kUoMvOfJdVWBesLvoBe9GAOUowm80wS9yAp1VYK1rYJam2hSGK1FuOhNmlXH4SgkLZJutn8d/b7ge89C8tvye7MMy/VDzy3qz5ZjIVRbsijRcN93fse/yjc6232dVNzCx/E4RjgiYGD4T3SkCvuT359rD6+rQiHCpl93XOViz7iALS2IalutDoy8zyMJVzkF25dCrfELeipbVNjk/VwC9cX63eYfX1ko/AeOZQM1MPTAecrfBN1av/xcM5EuO3U+lf2F+pIrSdZ4QC0Pi/pXqNDs+irscOjXcMV2eE3+HCr38Tgofqvo0dC4evacJ6/2b+fbBeu6Tj6/p7Z99Pk0Fg9PAjop3dH64c1D7dohgOByvNtUZRtdgDKIY90k9mxIaJlKxc90d+RrHIAyqGvO7nSi/5idXSIaLlKEwegXArR1ObgENEyNVWrJKsdgHIZvr33Ri86ZXR4iKjppb0OQDn5KN1uc3iIqMmd/OzWbdc7AOXko+RmL/qH0QEioiZViD7rAJSbj9Oq1REioqb0w4DsXOkAlFttXXJdLnrC6BAR0VIXZQ85AO3Bx7rF7BgR0VLmHYD2sW/9O1fkouNGB4mIlqbTg11ZlwPQXgrJ7jM6SkS0FMW61QFoTz7WT8yOExE1su/CiZsOQHsaqVTXeNFTRgeKiBrTdNFZ3eAAtLdC9AmjI0VEDSiPUnUAUHf1y/JYh62OFRFdSulevsoHMGu4knR60T9tDhYRLbKp4c6k4gDgv7zoU0ZHi4gWUS7pow4AuGqfqMylbzkAOJ/w9KxC9KjNASOiebab3+0BXJSPqvd40WmjQ0ZEF25yQJK1DgDmw0v2vNExI6Lzd2ZQsh4HAAu5Va8Q/djoqBHRnGVPOgBYqP6OZJWX7Bubw0ZE/yvWHQ4AFiv8FuhFJ8yOHBH9U/Zh+FbOAcClGJLqRi/6l82hI2r7RrgiH0DDDMbZw150xujgEbVp6VdDnS9e6wCgkcIFQTZHj6gdyw4MSO9NDgC4XY+otB3+fF1yiwOApZRL+obRESQqfbnoeNGVdDgAaMY9+j5K37Y6iEQl7lv+swcwq2kf+qJvGh1FojK2J+9ObnAA0FSz/+nra0bHkahMjdS6k2scACyX8KGfi75idCSJytCu2rrkKgcAFvhYt3rRc0YHk6glK0Rf73N9lzsAsKSI9TEvesbqeBK1UDN5pE87ALAqj7L7veiU0RElaoWmfJw96ADAuqKzusFH+rPRMSWy3LEiTu5wANAqRirVNeGcb6OjSmQxX6skqx0AtJpwZXEe6QdGx5XISmfzKFUuzgPQ8nyUbfai00bHlmg5+y2P0wccAJTFoGQ9XvS40dElWobSUd+V3eYAoGzC75Ne9FOb40vUtKZz0RdqPckKBwBlFU7mK+LsGS962ugYEy1l3+eV6l0OANrFkOidPtIxo6NM1OjO5aLvcR4+gLa0e+2rV/so3e5FZ4yONFEj+tHH6b0OANqdj/XuQvSg0bEmWmzThaQv93ckqxwA4F8DsnOll7SX2/eoHGX7w4mTDgAwt3CsaB6nX9occaKL9ruPdQtX4APAfJ+xH+kmzuOnFuqs/5u9M4Gy4yrv/AuZzGQmy2TCySSZ5TCByAwGszlMCJAhJOAMGYaYGIMxEBvm5OAzBGLGIWYMGGEJ2ZZka/MiI1uWJVm2hLV3V91S7/u+vPe6qrpfr1Lvi2x1v1tvaQX31Nd6dam+uq+W192l6u7vf87vvKq71qt7v/vVeusdP96PU+OiUChUYVPz/pY5kO7Cy/xIuPlxFbx1EkGhUCjUcu/vb74ZJ+xBQohu3qv/PFyRiqBQKBRq5VTy9q0fMwfZ+pAO/sjG4aLJ1/E+PQqFQq3+x3hux9f4kKAxJ86ZNrkf3iiJoFAoFCoYwadEyaZH7jYH4q6wOghknWA+PEreseUBnCUPhUKhbqA2Rza/Rd605W/Mgbk1tA4DWav0m999+Aae0aNQKFTIZL4W9Wl8hx9ZAWLmk/dfxnv0KBQKFWJJvQv/SnlI+bry6QNtyju3/jykDgUJGzdtWai+51im/Wz3VGwsI0fHsg91jMy/P4JCoVCo8EjpTv8BUenXZJW+KGk0LmtGr/mbkGsm+smD8oxy6w78OA8ipOQD239e/5BE422T0/rE/ASPOp7VY2PZIx0j6XubRubeGkGhUChUcGptXfgVRZ/7CNGMH0oavSBrtBscvB0zrMdCis4myJ7GMeWzLxjKpi2hdT5IQGwy+cyBTOVTjbP6EJ0Ex+4FbSI72jWeKY2OpjfHhrO3RFAoFAq18qoYXPhVotFPyhrdLuu02VzWLGSV6uDY7UCYHZa2fKSXPChPKX+yKxtah4SsDrfuvEoeKJqRlUt9skZHY6OZcX0iO1Yo2ni2JT6a2d45PP/fIigUCoUqXBXq1K8TzfifskafNGljTlujqkmXBXP6NiANR9cS1GQXeSk6RO559Ypyy2N4r3+98u5tPydffvkKOdA+JMfnrL7QU54wLMc9uhKoY9nO6FhmT+dI+hMLCwtviaBQKBTKWWe7p39D1lKfI5rxjKzRdpHDFjlwkYPn1wWoiwcR0Ssaea7tEvnbY1eU9zyKzn+tc7Pp5O86eoU81XyJtF/RBP1ksGkozRz+SqNNZNXYWGZ/56XMX55YWPjlCAqFQqFsT9Zr9FOSRneDkxc5ZzMu7oQoPfw6lSUqW+6Y7SLPtFw0zwrfUN77OD7st1YwD9TIXUdmyd7GYdL2uubYP3Q6HBvPCJz1qjj/eHwss7vj0vyHIigUCrURtbCw8EvFKn2/rBs/krVkg4Mjj+WIcsTccCmTxecrW4rPxckrWh+5//yU8mdPpUPr7DYqH9mdId88PU1eig3I0SsxURsL2lot6abXHPJkdtj8HcnDqB0+zi2PKFwdzzbFRrMPt4+l3xZBoVCo9a5ilf6erBrfkDVazBy5EzrtBDymY/ADvigPF+cKqRjVlG1VI+SLR64o78Oz/xtxP165/eAcebh0VJaHugts056a/tSiIwaH7whz2O5p/ZbVNZ45Hx1J39Pbu4Cz+KFQqPWjzeZDTFL33Edlne4hGu3gHTWE5cPJ4UO4AGF6r2V6rYeoyQ75VKJbebh0hHz+8BXl/dvxm/2r9Aod+ewLSXKkq0+OzTm2mahvWbC2V5P9LRfTrg66eyJ7yW8chFt4Ta9PZNX4WGZn50jmpggKhUKtVRXFrvw7Waf3Sho9D/fmRQ4dwk3aHGh3yitAmN5rmV7r4csj5/o05UNPzIfWca5xyF1HXyftb7i1UZu9XfO010B0NANO2ZnJ7EW/cRDO8JceGFLHs+c6RrJ3Viws4JS+KBRqbWjx3rxKtxGNNgocrchxtjrgmFeAML3XMn3Uw8ojz7X1mZeb8RL/avPnTxtSxUjcoZ1auXYVtdeQ5sHZmww5OOohPj3Lw2BhwrL49PY4c/s64qPpzdGR1H+KoFAoVNgET9rD63SyRo9zzrXFRquAFnf85xWndS/Tbz3kR2UXlU1b3gytk1xv3LpjXj7dq+bpWy0ufa/9QjcFB7sm0Cey/V1j6WPtw+mPR1AoFOpGq1SfeytRjftyU9w2ATATXhDY6+Mdsdd8BaPSZvIP50ZD6xjXM+bVFPJitBva0I5Lm7fAZf7yhDFoOtO1xpA6Pl/aOZb+Kl7uR6FQgUvW0/9F0ozvy5pRYw241y7hJxvgF9ZXG6gH4B0+rHvJV3Dd8blm8tVXpkPrEDcC5pcQyd7GHuhvDIc2y/WJaFWfJ4c/AHBh/TkGHNMXzgCrw6EufTLbFh/PPKBOLfx6BIVCoVZTkpq8mWj0MVlL1oPTtLCcvT1cFA/AsgMuecVh9rM5e7xbPjtu+QDT2TeRLxy+HFpHuJEwb6WQJ+sT0OcA9z5Eo9V9KbtzHbDRL0QcP2BHGO4/Tb8HWH59IhvrGks/0j6e/J0ICoVCraRyk+TshYE1P0adW7xbGv95Wb0NDFu4nzpd88VmG8idL82E1gFuRMDp76xLeGlXuKRfO5CyHGdf7petW3Dr/W54TNcH+I9n4eL4qaxmHsTsIJrx+xEUCoVajohmfFDWjKdk1agFmCMUwOLFaVm4l7Ly5XWKE+O/LmG+6JV6cschdPZhdfqP1ySc2vlaHG2rG0yB03SlZzLbC79rgbIeoy/3Uaknz/ek/mMEhUKh/Ih00feBozepuQatht/coFojwj3eP8zxusbRajteymS4b0MN+dKRqdA6POSa09/bqOdvR1oNt3uq+1O9lkMXwJx8YjKbEIQzBPlYmJ84wE89AGybhTaR7ZU1gwGOX1LpztI4/d0ICoVCOUnpmfuvskqfsDtPotEqwL4ugne6/uL9l+m7Lvc4cbn3nRoOraND7A/yvUle6Ig69KdG0+GDo1w3tA2nE5JGr+PaZ6OTW4k6+9sRFAqFskuJp/6zrCW3yBqtMKn0QQXDZzwXViHCR3kV/rfTHfJPxQOhdXCI6Kt5V+VTiWZxXzLqKntpj3mWvG6o6U/1yBrNS27Gwe8q0YVfi6BQqI0teI9e0uj9skZLTSp8o9Jyhs94CLMvi/BaHr/uns8dsqu+S9kUUseG5OfWnRm5YrT2+r5k1JT1eHb43Rw9fvCf1z/6eLaH6ODYvZBskFTj6/BdiwgKhdpYgpnxJJV+WdZokazTMgYMjPDLhQH8uiCta7xL2f7xX684PZ/3RHez8q6f4HS5a5U/f3pW7rxSwbc3UaneM5G9ht0pw7o7wrziMPd8BaZntF1Mw+RDS1Gp7gRMkEU0+skICoVa/4Lv0JPu5Ccklb4sa7REQKkoDAZM+OURluEez/Cazq0ewbrf/AxSPV4FZ4mhdWaIJ8jdL4/xbQ7fxNfGs1rPlAnnXCHMHUFehzBBnCte81X0pq5z6ESjmhdkjR6Ru+feGUGhUOtTRJ39Q/hEraxRJR9wBiAKsztIWLcQlSGOF8Ol80spw1u97L+wNHy++GyJ8sn9b4TViSH+IN+/oHN9oK1jOKMKHfJkVvWKPa9TmCBOiN3Re8kXH8vkc+SqG1ZaOPiBj1xJvZd/M4JCodaHTgwv/GuY717WaLGsUiLrVM4HxOeceyW8ssZmsWOfHl3yKdIWkyaY1CT32lOZqHy3+lgen9gHcj/1MccvqJf8/Zm+sDovpMApeE/odVb7Ql9tHEp3JaazXeBQ4de+7BXmkB3y+S3PT7ra/nSXrNHloDLAzvXkHREUCrW2RdS5P5V1enSJU9OoZOeagzdqcg48WtJN45W9RrxuIB1vuZiOtw+nuzpGM11Rk9gYcG3ZPFPqKk8YcUmjS7h2MGDAIFtmr09Qb7F9m/wi/k/uMMfP53uhoxG/fLcO+fAuKrfMKLm2L4O+nZjKxkUOFcI9Ic7Hwv2m95oPiI9l7LbWZQfCXBHng7AjRYnM2yMoFGptqVilvyeryc3wUJ5JMQeEKbnZx9pNBx8znXvMdOwxmKO7d2opTgNf72Q2Vt1nxMxyxOi0M/dhk1Ko145gm/zC8i83n1Q7cUG5dUc6tE4LWRbkS0eHrbYnGo32TObv16I+72YPfJybDTmFu9VltzeBI48tkzZJpf94Ql34lxEUChVuVVQs/AtJS35R1pKn8ji7UrhEr+g0Vm86+dhYBgaWZQGDZ0Wv4WUwaTepZI6W/QaMSs8B9jByx6GxsDorZGUguxpaoa2h/3eMZKIOfdqLw49aFGIzheaF7ZY1ahFbBlEBMYZKCVwdjKBQqHDqgja7iWjGM5JGz/PkzrBbynqMaPtwCs5wYMBZMfSJbLS0x4BBwxXL8cMlVti2IFl09HryLADLEEaeam4Kq5NCVpAP7kjLDdMy9L3a/pRjfxY5aI7OHNGAAJsFG+uEq2ZgR6vNta8MJr95vnXh30RQKFQ4dGJh4ZeJTu8mWvI0ODEOAmc05QkjCmcHqzkgdY1nokT3Nai05x70OxcoWvIMAMukeVoyL+WnAnU8/+O5KfKFw8MbelKf9z6WJfe+OqD80c5A9z3521cG4cqSotPOZRz0dnJEg6BpKBUFZw8E4fQt2yQafUFSjQ9EUCjUjVWxln4bfCULHJid3CXrahjYWi+lYFAKhLbhFAxGPmD3+IthuwPna6/2B+lwoD6rbuW/79uwr/+RB4q6YB+QqnFJ+cjuucDq3vTIm+RQrBqe1m+7ZhdrgvhYBmwlODTabj84hpMJk2/CGz8RFAoVoNhZffIOWTdOwP16O9Z9ytr+VEf3RLajd+o62h0QxHvKx9LWmPUSjV4HDCIALMOgYgsDWk0U6z/AACMC4iwE4QxP+V5VywN9Kv/j+14nsSuL2yI1TJ9XbtrAbwR85sA4a5uTvWXw+lxgdX90z6wcTyrlCYOzCz/9XJzeP+5190xm20t1ZjucPXEI04jDXagW2ZWkJZ8tiiffFUGhUMEIvnlNNPqYrBknAUk1XgOurdMSRV+cXMRpkGnjYGGieFFepzT6eLad6HkHkjZ+nYMNNCLgf1rYw9n/Z4jz2eOU256dCvDMcoEcjpdb26E8UdcQWmccBDdvuyp3zJ5hB2H/+0RvkPWTh0vb4KA4NppxtBGX/u7LxgqkrarPaGN24582wF9adnZ/CrCPMYCsGz8z478CDwhHUCjU6gnmwYb36sHobJwA4GGksoTRpo1nYIDxx/R8K8CWbXjJyx8stF3KwMAhohUQrjOSDeD0+UHGD4I8JwArjjzZUBeog7nj0EX7NpAvHh0MrTMOCPJ0czVrn7rJs8otj2UDq/9929Ny00xpZa8hcMycTfi0B0Cc3j+NgymwieXQCvhJC58Sth8gM/vhkDT6ONGM34+gUKiVFXzeMvdVu+N5qKzqS7X0TGVbzEHGC605PKcX4ZSmPGHAANJiG3RaXGi1yD0hfNoaXNj/hGUuDHBaJxp91QLWpejca8ofPxnYfWO4dC8XDRSxbYjNnQDnFlZHHBTy3S/329uM3H8+GmT95L6TGtzLj46mfdmEKI17ev9xLZfSzCZstKwqOm222x3AbIgj126HJT358QgKhVq51+0k1djHGdsrQM7oqmv7U82JqfnmxPQ1/AxIkN7CWrfHec3Ph8NAyg8mgEsYw3L6gkFG6MjF62xfMciDclugjuXzLw3Zt4Psb60IqxMGAj3Ljs+ydpLrJ08q7942H+C0u/8sk+HS0h6jpXdqaV9myxzO9iPGKV2+stoupZu9OGcR+dJ4zFsKfZSzHSF2eyR68u8rBhd+NYJCoQqXpNPb4CiaNzb42l1uubJ+IGUNHk0WsO4V9zyFU5FI2QeTJgCWvZL7jvdr8F+XwTFGy8wJ85WwdKD37o/rsn07yF1HBkLrhINmX3PlEifyd69pQdYv33W0Hy5hN11MF2oLLI9/+xOX1XopzWxkuYC9McThDLC1nAM/xvqrE7yd6XTHhW7jP0RQKJQ/wdGypCa/BffrwbkDsMxRVt2farQGmf7p+Ua/QD6nMFh2y+9E50i2kWg0LzDQuGPUwdkE2xf8/mDh7nHkO+c7AnVot+0fX9KGrZePmw+szYfWAQPBPtswuKRPlw2fhCf2g77dopjOTpvIOvZtP3bmMw+jcSjNbCNoYBKqJfaj0SMAZ0NCO7OWF9/Z7577aASFQnmTEk3+e1mlj8KZfY4jPGY8qepNNSbyDBx9U/MNXuHz+CnLdeAz05T2GA1w9rCcwSg3Je8RHxxeAoQ1X35FuSW4s3uA7Kwrt7ch2VpRE1bne0N410+uyo3Tx4hGX7K4cPvBoUDb6AuH++Bd8/KE0cDsyQG/NgC42U9iOttY059i/R3sRUS+OKf0FoJwBpw82G3H3h6w7mZn1oEBy6/TuzcvLLwlgkKh8ktSkzfLmvG0rNFDFnbDA+C+donpRHumsk6OvN4BPg2fr2Elab6UhkFmBaAKPxBZsHABbB9+60x7wFO5UhKfW7Kt5ix7o6F1vjcIeXNZ7ZL+/nyHBOGBnuWfSpyCTyY3DKSgz644TnaojWcbShOGX3uo94I4D1+WUQNn6LzN2IEwNyw7ZHl0+gA8bBxBoVDXS1bpX8gafV7S6UE7ZviLABjRtUtnRq06nv3FwDEzXwfAMh/mjjgfG6gKL4uV1zOZrSOaUec4MEG8N06yfWIbkIT7y07TzFHlPY9mAj1z/Pa51iXbUDp8Aj+/K+Avnhm37ydoQ3P2vZmAH6zszTmuqvbhnG0V1ud95W25mK4nune78G8v4rKWhtHjYEP2ccZuR2xZAKTllzk7fBS+3BlBoVC/+MKdrNN7OEcvdmA6LTMHCRgsAsO85Fhrp5C8Vb2pWtfBSTVqHeMAjVbDwMzvFzhQAuAeIsTBL2ClI9+VGoN0IHAfWq4cO8a2Bfjm6bbQOl0BQT7YKJ/uO2nv8+QhpS7Ybdjyc1keBMd3jGhGTedo1rNNFGJTXWPZuvIeo86LTdiBsBXmpGicEY5BYljavHk146lind4SQaE2us52T/+GrNPvWQ7L7rh4YNaril4DBhlXvDhsFudOzTLy1wCtl9I1MGCtCBpV+H3E9htbTh4AFpdjsy+al9eTgTqQ2w/2L9k+2IYPbKehdbo3GHLPq132tiRNMy8F/XAj+drxONQPV9GUblrdNZHJa1vwWwjdk9m6+sFUHRE6dP84HCS4ArcG84054KgFcUIgLeCUZtEWdfqXERRqowpeYYEpcsEYiJb8qR0IswNHzopGK9XxTHX/5flqcKI8EA6weAF+8y2zPEb3ZKZa1qgPjBoxLM0xtm/Y/hMjb6ssC9yB7W87v2T7Hq+5EFZnGwrevS0jt15+cUlbfumoFvA2ZOWmmUNQN/Qv0z5rTHuDPr0srP5fP5CqJsL+7N7vC0dsX7mpcw84jDmCuOUDVzLhOyARFGojCSbTWfzKnZ7cL0RNPrcUeq7xYrrKHDwKoZrDNa17fv95S3toFdG8YQ1M/DqQWy+19g0MSE77T/nY3olAHccfP/kG1GvfPuVTzw6H1tmGhR9cqIT9xdrwmPqzoLfBfG2zjtWv06OKTivjYxlR367mEMZD3tr+VBXRoR/76/8i+Hi3vOL45CnYz2xfe8BPekjnwrdxkh7UhpGiG7fKurGXaMYz+YCvUjF0ehAGnsRUptK8nOgb3jF7Seuc3z3vwMx8BWDPV9eXglfreCoAPpwNTtw6YOWDd/Nh/8Agk2//kYOdJwN/6vw7RbX29pPPJF7Z0N++98rH9kzB/rK3ofkJ4YmA36yYldRfbIP13Ez7cGZJ34dlARAPV+Eq4eAcDnBZH2cI+z/D3t9FiOyDh0/PcdxuH7Dsht/0kM4JSCPr9P+V9L/+byMo1HoWzDsND7GYPM2Tz4BkPXm2aSjNHCtzqB6B9F7z5kvjJb9b2eZ9fBjQPOF8QMDCSmC/OUHueEkL+GG9q6Ru4gV7+yl3vxwLrZMNGeT59pN2e5B/WBr47Rh5b9M5ex/K3cdW6gdTlX3T85X2/g4H4V3jmcW+XTOQqrjQnYJ+uSx8HCBUes6j0nJ4R95prLHi/KQB3POJy5C05CNSb/J3IijUepSkGp822WcBjt+CrfPAJWmdliemvDt4oH9mvtxCHCfGe9nivE5lxMcyFdbgw4D15XEk775rnH7OnNgl2Ae//uaQvmQbaicOmNuAM+t55TPP9y7Zf22X98P9/UC34bMvJPi+dM1RJc+AQ6/qTZVX9KTKmXMX9OVC+rd7fnfbEYUTjUowjvBjDw+E82n8UFA+lW6Dz31HUKj1ooWFhV8ievIOMAa4lG/BjIsLB2zhJxqH0uBQ1zw9U/MwUK0sGi1m+4tD/p5cFrjDer7jxJK2/NaZ2tA61zACr8cVDR6ytyP5yrFOiAv0ozqVYwdE9pmbQKkE+t5aAL5D4TK+7PUMyyem0HzwmV2lO/0HERRqrQucvaQlvyjrdA8gaXS3BawLwllcboBRuifmSwdmljI4M18mAuJ4HNK4pl3JvP0muSk8SxmwLkAcLwbOXmB/8Zj3hMcDdRQf3jW1pA3jyT3KB7fPhda5hhTy1VfalrTlie7DQT8DQf7hXFU++8ydnZ6EvreqMDsQ45K+CB4Whe0VIfhf7rB8YgrLx9hB1Nk/jKBQa1Uwl7Ss0y8Rje4SYTcIURzcO6xIpMCZ+qEEKCR9EJR0p6wBqQR+fVCSLw88vHfdAHMqcShwR/XdolJ7G8qPVp0Lq1MNNTdvy8gtrz9lb0/lE08H+5bDR3ZPuNlnbp6HIpPSVaSEx+UgQM7NGLjLiXz/y2s+wG8+N2SNbpe7594ZQaHWmhadvUq/Aq/e5cNuEKI4uJzfNpxmTplD6LxFeE0HuKVxy+tWNxzAeBnAuLgSmOfcgs8P9yivG2TuO1kX8EdgslLD1D57Gyp/9hS+ilcg5MHiEnt7KpvLioPeBulU70En+7QAxw8P1kJfFLGCzp7h5Ohh+9wQ/S8/+QD/+dyBM/2iePJdERRqrWjR2WvJuySV7pRV+gQAy9Y6w2YQEGcnZyRSz+R8yeDl+Qs8IocL4SK8pgPc0rjldau7ss9wct4MQbxiAeE88FDVEmf7J7smA/7iWqe9fZVDsSNhdaZrgg/tnJG1Odaecvsbe5T3PmYE2qb/53S1yD7z2i68ggnz0quUCPq4b/g+Li4zeQZe22UOmI013HjDhYv+lyAfwx7mnldcnw+2F+tzN0VQqLAL7tnLavJO6LQi4AhWBJ8OHmYp6zaUwcvZdUV1vwFOezU4xPbluYHnAj8jPdz1or39zKf1o6F1pmsEeWfdz+w2Qu59NdjvIfzp3tF89ulsu3Rn7nL/cThoX9F+rlICzw/A/ABwGdx9LBHjntZ97PJTNqz7QdKTP5HiV94RQaHCKnD2RDX+GqbLtYCvRQHWOjyRagHr+YD79/WDaWI6yXVFdV+ayCr1DT/o8cDtD7bv/m+xEuyEMftGoD2t9pbKRnbD+/hhdaRrhtue7bXbhHS2/9lAvza46ZE35crRPbxtMnt2htk7PJRmzdEPs9zBfX8vfR4OFuAMHp5RAQefmxNgu1t9ovHH0zaL87G8XsYtQbqCkbXklmIt/bYIChVGwcchOEPZBkeqAAvj4vOi06MdIxnJdJJ+kBn+8hFAmM9/ebLTdlT1pSUYyABrUBMB9yQBtswNhlY8Q6XnrH2n/NVPtUDP7jeXnrEGSWhrct+p0tA60bWE6dylooF9Nrt4VLltfyLQtn2k/DXeNqGN7et+bRvI9Zcn2ANttlfbIAyuErBy/PEov60W+dKLgPR2HP+Xe5nbCkXSjYfx87qo0ElW5z4GhsFDtORWwCFOCLw/2z2RLR66LMbuRJ3CCoxjYeI83rZLVEZlwiiWNboIc+6wzuDi2LI7i2cVanKr+d17GphTeP/2WbnzChsgF+v/wI7LoXWiawxy7/Equw0puxsCfTZCvvNwi8hWIcwLfF73cgovVxwuZjllu8WJynIr22k7YRreUn3urREUKgwiXfR9ME0kXIKyY+/IsM7jZJBw2W8QnOgK4dd5i9Mun7Ie5vBXnMV7mke6Ar1/D2fz9jY1HRI+rLfCB1RSfG7RjiybUT68ezy4hwefmBTZKoQ54eTg/JcjJl9ZLGwZ9fopm98eUVluZbsdmMga/Y4SXfi1CAp1I1WUyLxd1o0fgcPnsXdyWHfCngYu95X2GEWmg1wOxV5xyuu3PLdtUrqXOOkiN/ykhaekzQlTpCDnzZcrx7fb21H5X8/jw3orDNlec2yJfTwonwnwPv6CXDG6A+r1g5tDXc1yBPG+yVePU5hTWU5le94O1fhGa+vCr0RQqBuh0jj9XVmn35PV5GYLoiZ/LALiePKlgft3lb3G+aGZ7Lqifzp7XtLoqgEzi5HbD7YH5ojuONS8pD3bXt9qvo+fCavjXKuQvz7YDvbBbKbjylbzFb25wOrfUfsSb6d+bdt9XBBTSH5RfOH1utddYDzD13bo9G547TmCQgUpqffyb0oavR8eKoEzfPi1lnlYPEOcloVp9Mna/tQ5y1EOzlw9tx7QJ7LwYN2qAa9CmdPbjgQ157v0Wvdue3uSzWXHwuo01zTv3kZJbPbHdpsh950kQdUPdVkOiNmuZ9sWpxOFeS3Ha92isJWq18+Y5xRX0HZoxl9FUKigBJeVJNX4OtGMH8qa8QP4hc4Jy/ALQJgdiLPDpWHlAPAaT/1AijnKi69fPZvjjI2zgnBhPO94RWmdyvOZ/my+dB3DqTPwmhHnpM8AMFOZHRbuEC9IfyCwM+xP/zS22O7VYz8h958/feFTz6qmY0qF1mmuccgHd0yTz73YJO+oPSTFkg+Tuqmt5hS8RhB1m/U2W87HbrNONi6KkzTj+xawbg93Kte1TjGsPqdt4cPt45lgvBL+R95J8/XAr9d9YSEqawldxociKFQQkrXU55jBqMZD8Gvv3NayE05pwOE3DqaY43Rj6PWrp3n8O3T38peb3vxP1zlwWC4EoiVPX7deMXY0IAf0JvlByavmZ1TbzPv4+OnboLnlsVnyjdcIufNwXSD1fXxfH9gr77D8AOOEHT7cPnY4l++/Tp9xzAF7Ha/4feOjfoaoTMDpv+EX9lCBvH5n76jwyojAgBk+Oj1j0eFfTF3nzMVO3h2RQ/affvmU9RqnmaMWOHA7gnBXlOPaqYAu5/8zTMoSWoe4UbhpSzCTG/3RzgnexsHuLUQ2zo8RbkA6H7AynRxivrLz1Ssqw8l5O+Xj6+frEv1/1//Ap1HpPxJ19rcjKNRqPZEvafRBeFDPgq2zzgvLAoSGLk4H9/DNs2HmKC9dvnoKgOWlYYyTAk4J8rG8DvlF6VmcFwTpT5q3Ek4qMMuYichZQ7id68ONkzwQbo8nzzSfD61zQtYu73k0yds42L2FyMb5McINSOcHls9hXOHLdgsXlMPCnP+je/2icdNOvnKc9jEg6cbf4ZP7qBXX6Y43fktWk9+WNfpdO0Sj/wQdEn4BFidIxyMqJ8fj9YMp5oQvvnH1NQCWncJE8YCfeH7drXyneuzh8bEMOGme/8/euQdHcdx5fO8uV3eXuj+vUnd1dVVXdZWcfXblzudyXA6On7Fx4ji2E+JXbGJf8Cs2gfh98fPsAAYMQi8jDAbxEkY+Pzl2ZoSxjG0MxgoYxO5KCJAEQjwEQmhnV9IKW9dfWU1aP/d0z8yOlpGYrvrU7nb/ft3Tv+lf/2ZmZ3pOgYWGRMR8nQ6XsWZvXBvaoBExejl7Wg/1cZkfq3xbDdXRA3kvyHRp0KU6Yr6sXSc9WTtOZURGmqfDSGR+GotSlIJKtbUD3zBS9q8GLyGl7IdF+ABGmVhOQRmFlvO6sODEh3uypwLp/uP9rwN8V+XRco6Xcpm8Sl/Vjpi/cW8WgdkRI5V5XUTM1+lwGXZDV/T++YgRCfjcx2V+L/NxOkfoIDpaIM/1KLq6ZTKyunR9lOtRWXk9urY5buWsVOb8WJSiFESKJ9JX8MHKAv9DInSQI08Gyii0nNeFu1PX78qIwbR6CEmeY0CvpnpUn0P1eJ2aQF5NobI8v+VY/+tWShqoRapFSL406Ivy+G3O2fS/oQ0aEaMX9jQA9XH85sh8nM4ROoiOFlGPoqtbdwLCkek7lcv6rqpH0ba2L1KS9pRozf0oBfK/PR+kWN5RBi9T4aYOztARK4LlmGBHey+C8ohjLtr6amiDRsTo5bxZR0T/JP7qyvd1UB23dbppR1+Pvq58+uK1Hr/2wqPS8aaBv4pFKUp+0pq6gW+yQHIPFtgBOIrk38U8J1BOcZLDgBXl8La8vR251fs6/wSCJz51cFlAdAoKb5/9PVGNd4OPOLVtL4Q2aESMXi4pTVIfpr9VQMYrXFeX76Yd/bbp6/LSF1kb4hynq8d/G8jPXBuLUpT8pHgycwNu1OPEE+nJdKDxfBkoo9ByBQuSh/oGA2dbZ+61YXTlViEf8HIK8qmMClFOp4P2Obq2G4/0nQrIeK83EH7j+yoRXk51VPlCPb9jz2gfD23giBiVsCWU31f5qt739dB5hdfjlC+2TWX9bp+snNaJ7yqGzr4fxR31eIwON97hiiUPyrwdvQ3kfSH5Uv6vPn12LEpR8va/feY8M5V+UAcGr6qM4lROdZnDzP5jWw+CqhQSeEEgsoAE9rzY1JwVA/kqd8jlSXAnpBfC2WuuWbAlrIEjYpTyzHsVMr/VzQtELiTQPviXR+DFYjt49wfeY8H8cLmVslet32Wv+mAIfF/XYL+GK5aQgSwW1KF1iQcB7rdHDl6yg6XPY1GKkpu0prH778xE5j4WRH6jgw3iB4BTGYWWO+nDKT7ak63a35UbtezuyFWZSbvKCI5VjmUJew7saD33XnloA0fE6OPsadn45o6pbnxe5dthQd8HvTzO4hmzmd9Vij64rtGuaj4mnwtaOnNVjYf7qrbu76n6cLeNeWEpgj/q4vXzYO52e1QYqfTPBgYG/iwWpSipEt7EZCbSN8WT6ftl4EBAhA9AmSzyXZfTuhG82BFz6/HcigNduZVfA/lAKBcdjMqrAjOvj8tRPdqu23o/bs6uZE59Cj4x4DtBKoNPCvJxtkDLcaYxaMNtJx5gb1I7GtoAEjG6uGHxeuq/9LfOt0W/djuvkDKtPiAySsi85LJOeyoOrJm/LYMPAu6LViq7sqlDPh/hO2XP0dzKun090FvBgn8R6ubb5NZO1M4Uc6f977EoRUmV8FIG6nwcXCrCTXwiREbqtFwXqORp3UYyU87+x18OJ5LRdjy3HJB8LbKDBzf16OTE+nYd7sNkkDfiwQDPw6VDfIr5OEA6ZeOpa6K79SOCOLu34/G9j4j+C+T+TGXkfk31OShzkpPl03bVchT9NtM68aZAnNFz/xNBXv2hHjI3uKO1M7eirrVnhdlgL8M770V76fpI51iTksxMii7tR8kxYV1mDBLqfBws44hyEeQ5AR0VKt2h7Xh2c0sPgrqKZQLL/SDX91/nfkZtYxaTgSN84vDJMl7HV2RKqP2sq+Z/GtpAEjEa+NJ6wioX/ZHDfZsHICcZnX9TZG1QHTq3yNqldQA32yHLR+DEWT31PxG2qFbecwY741/+wZ4sfLqYB2tFP7X9E+x3XSxKUaIJ//dgiUadE9I8PPvphJHM/BpwXaqPMg7kad24LFXTkF3WOuQU7SdyS0W4g+G7V6An6pNPnd5yVdtb9/UsNZO2IzxgA1Km1AGyOvAiDdhwGJ913Msep9oW0mASEWa+/cIXxn1vVoq+TH1V9GfkiTIUyAAvsrxuqk9BXap2iLxyG2h/h86e58PXqC9yatiZeXMn/D5vMLcs/ay1Z5mRSg/eJCn2ifZRlU+xGrvPikUpSmLCoxwKRyROoSeouvD/1s6DfXCIUUHTkdxSM0UCdpDQiSdhL8HkKLO9ubN7kjmxajV7hW2vqzfgnTO9K7RBKCLfV+oec7nIzgFzxoYXdf5J/ThonOr2Oof4nXtwsoFHgzU+iAAd+Byyrb1vKe7oZzygs4Me6Nq/rG0e+OtYlKKEVL1/4G9YkLrNSNl3mgn7Li9AB6h1/deFZ1hrd2UqmSMEzVJOUHXuO5arfK8xg0BcGTR8gqF5LODPwASgtK3Z8qB5x6rXzAvnNrLgn6X/01pXz//AXL7jcet7c5tCG7A4587otKa8W2HesuINc/zLH6FPLK8LZ6VeX/HrWec7L/RZ3515yBpXvN26duE6c+KqKtg1tLYSMCe+ttJ83CyquWhuwqL9Pnf6sZrLyraYj8RL4/Xd/6Xzbdlv4Mav1bJ6XTHoybZFVTfVc5LFpXCc2et8kulXth6D7wfPjva+ShxwYFuCmFfxWvNYlKKEFG/oHhdP2hMBXpKjgjogdDi0LO+6uEMmMy+zR1qWHOw6uVjGgRMnlwAxT+VMkPVaRtvj8N9tTGbjnswSPhngzBuf8ZS9mIIywGVkUFlazvNwJgI7ebJ9VeIhq2jTs2bljsfMz4/fxfPZmundYQ1YYqB26q9Z236fWZV62Czd8rRRtPG5QV7Z9t/W8vpHgBnf+6Cxof3eYbbY0X1n3Np3f/yNpqnG0vpHBynZ8hR0YSPom+/smmJ+emySbJyaD60pC62tRK5dWMO3H3ayyj970izZ/Iy5vu0+2EE2bpx8G79lcrQOWk7rUyPXpTI0TybDoXpAdiCC13M7+aboj5uaeyoVc4Vr+LzD4fWwvwYr2TbO8+rfTva3tqe/FYvSmZ2+ulHPvgMDwg/Q5fqKwSaF6oh1ER7/sCnj2oFoUKaoZJ10de2xR2yWIEDTIK8I+EqorKwOvEZYZjNqd7f7gAXT/tAGLIH4xkN30z54HXc6fdjUTd3mPW8sDKudhnFZ+SeqPtM8Iltw+DbQsS3ONSpdDtUFKh083grfcuPDOAlRzBGBzFUf4yQCTwg47CdVPi3DsrvRs/lneGIO8EM2eG/3C/4fwiccyQ1U36mMyhjJTNmuI32vMgcRIM5DyhQo6vGu+/mBvmGTAdveV1VARgeVldWBu6Sd7EWRlQ+bRHeemBjaYEUwzeb7dH2m+VTejb6rMXzX6sqw2knEHFeyVdVnRZ4PaD3+9f2U6/ebXOerR4HtRfAtne/WpDKLD0jmBp8sdqLlWG7xuobMq7hzn+4nP3NuvL7rX2JROjPTmsbsPyJgBwl1JL28XA73FHDwG+vEv78r8+oBjfO0d51cdNCFDCCyvqg/2DdsQsCEgc+RBs/sijaiNvWzr6xvP/9FWAOWiFnbPknXFz6GFDZR6nNdHdak6kVhtdMwLiv7RNVntT/qoT7rVY+ST5te5h9RF1fMRD8Wof63sTkD/y8IO9gcg1X5ZP112n9ONsAKfLW1A9+IRenMSoOP4SUzPzZS9q1BQh1XJ+8ol0zfwvlTnj1r24HehSxQu2ERx7ssPvX69e29C4dPDOmFboCsDior6uOGIlyqIzYi9vS+r6yzpqVDG7A4337+S94/3biDXZitbsYn1dHpc12tHR98uyS0thIwx1e8p+qzn/Gj8lm/ehQvuop+afXxpAt8yy3bhXmIzBPe0M83iw4w3m/MLMJZPrZVHJtO+09lAyuZPjcWpTMr4dIOBg0Fy+qK8AHGy9Ty+nIqK9bNcdLDzSpWKl3BLnO9cqj7pBQ4iSRfKe9VHzJsTexBx8fjMxTkkzLf0DoB1t/2andxYnTSYY9kNYc1YAl36R/BtrpBNtY4tMzruOVY0zY8GVpbCZg3L1upspUXv6a2dGszfVt6SHvatqgukLWPK2Ze/LHxcC/mgoKx41DvK0bCnq7rp7s5PXtj9N78Myjhkg5WYDIS6V9gAOCTE0+kJ4jQfDp4ZPK0Pgqti8rht1MZLu3X7s5UtHefrDgkZwEcBJ8cKkOcaYEKqs+CfcUnzT0L2HYNA4tlAEwGPA/fkcdBnlucdOKp9DTYhO4Lnd1lZVSHLdTzcVgD1ikuKtrGxwftP0VVRm1D4Xq6cWtYrb8Kra1Eprwzi9oNv52Q9VmE2opC9Z3knPKd7E/3DZXleW72M8/DpW7qp06Bnvtm87EcnXNEKvKcc75WdxtjXWNmAe65ITZS+jQvo0Tr7J9BCSsviQNk2EBIpX8uQvPpYHKSJ3pSxAGprIOWJdPPswUv4AxSuNMEDZyc3UeASYFAgjr5HhRDj+jcChtQO1FU+8XRzreuXBzagMW5YXG1twNLvX10chQ6/tnLitpCa68hjKrEvdRuXvrt5oBJpS/K+d0GWo/TuAaqPN4uz8NrbnW+Rw/E93V6mztoQPfDltaeBbi6J7M56aPejsnMDVh/JRalsZ1wdm+lMj/BzRsAOx+fHFzuEeH5oryIl3IKlXMLjmzxrGzyYO/8gydOnkJ0DvxWoNTDJ83b3t4730ym58cZjgEZZZI8CvJ1UFl8x6pZenv5t7U1d9PvwhqwOOYz7z2NPugIctxSv6BybOGieFjtBXBA4tU/qe/rba6fR3Q6Mn0v41jWnhtdPPYG/1JB/bK96+vzh5c5hpa50Ws43FuBvx7c2lJn4+gs/wxIa1Pd38HRHQfOgU8KlQkbuPsUL41p6uh9mTkGmE9AHinTQ+XZSy3mf7g7Mx+L/3Dg8G7hOlTfK2xS+q3KHn73F9VlS7AeCG3g+rfpnfGtXRPyGTckOLhG5RPmEzVPh9Zm4KeLq3kfaL9Gyu/zrcuPHm1PtZ9FOcwjrn2RBnw5LxO05VRWRhtr00xkSmUHN8DrPIB3p0RL7o7hVD0w8Bdmwr6GDZrrxwb2XRZzVhaUy7nDHD5xspzC873AnKt8S0u23Epmyo3TDN6V7cYecGCgk+MTgrSOG5esCG3gGr/gLb0d9H2n8Hy/9Rn13Tea50zrCKndvrTm192fr60K6dd0LPvddjdt4CY+fiDO/Q3fKdQn27owTxQetnR3Of7Wk/XVH+lzYlEam8lI9fwzBvlYAmtjs5tZSvd25sqYQ4DyfIAj/3EfC/QNyiBcBgoU7B93awvciMlRySll3mq6na0Z3xPGJXXNxdsnqfrlx04giLqsX1SG8nn8mouKtvjpF/72ozYqJPm2C130QSeDx1sl/lxGoX7ZcjR3WgI+exUv2v91UPbCo9l1dQN/GYvS2Ep47t5sSF8OJxhLYLlIBP2apD1v99FcKYK+H/YcyZVtbsmWmSk4dzgwk/ZjcGIvtuCo5LQyV1e8GcKFY2qCHDMiQdQVr22bwF5E1BW2s3vj+fcf8tMvBAIOt1HhoGPU//br5IbeNFkKuN/hOy7zc3iZSNMRfoJRWLbsy5bhefwg7RWtvjcG09qE/fcYEGMJ7tTMIX/01dKY9tzEoVzpofRJV+xlBwhb92dL1zfC4cMF7hz2aw+gktPKrN17EwtenaEJXP/6B9uoStwe9Ljh6ORd2/LO1+aEKuBfWroun37Br4BfGwVl1yD9gILlqcXAToM9LeN8fqAXc0jBYVcfS/Ha3CDtheXVnxsY+PNYlMZOWpvIXigGSCdQTlHpkbLAIO1K83A/AmCBfjw+cfc+G7wv1u3PljDnGAb7H7+EBfiS+oO9JZtasiVWIxw5fODpA1yyC9q+1G4csUyUse5+fXpo7sy/ZWVpvv33Oub91mNeMGdrKOx29rTjxuuNt3jxMQIZJ95087WlU7s6v/Da3uD6+Sm7GIh+iN9iPmXjXj7HFJbP2dyGgE/sm/+ckMz8QyxKYyPVJo78LYIiJ56yr3YC5SKi08vkSVlgyLbXaVtEOQxgXAqvabCLP9qbLd6w2y7GdzzDzhnuzEKZR5kg9QB/5EZu3+DtCcR9TMutS0uM0x7sv1/0kbHzhLDNwaMY656xViRvPt1XR/BOBHPyu793Mxac+os8EbWufrwFjVPbXtvD34F+fLiGcSTdr6NYwJW8jrr9vfNYcJ7EbevbznTe3Jm5IBalsZGw0M6wSSlpX+UEyqlsoaHb4UcGZ8l44QSc00zaRV6BHshX34P8VDhfIezpZDeaF9905EfW+S9tO22B67xZKau27SeFGmuB1fnUusnsxsfe02U346ZlJbptxFhT9ZkGbYWu3jcLuE+86mDlOpmv8mCv8tmmjlwRC8Iq5gGSp5MvVtW1ubW3CNtMA3cQNsaJYSxKozvhUTwjlb5M3NH4z8YJlFPZQkO3w68+bkjB2T6jqBDgcjzwpJdI/w9WzAqDPaXla5uvR+A9DYvF7LGqGyYUcqwFWueDbz9xWoL+tQsrg+gzykS82ovqFgqv7eGKml9/39Lai0BcUDY02UVYPS+IeZrq4sQwFqXRnfDfjJGwrxR3NH7LIHJEtrDkuw2iLl4ggcCKYOwWGshdkbDnAFFfUf+LuAqBbQyLPZ3KzXVt11oXzPm0YEHr/NnbzXebri+UbUaqHev31mR2w2F3oS7jWxOWFQfVZ5SL+LEX1Q3jvsQZLvdZETe+j5uE20/0z+3oDgYe1FVlVmqw3fFBzNNUN55KXxrdvDfKUzyROS+eSF8hgsfzOLRMJQu8llM5it9t0dUv1cE7oVOZZ+DgKlSBHHjVJ3rT8SgQjqzd2EJR7sk+fuTFMnNr1w/ZErIr8XrakXyMrOby0jeszYcHbeNmfAUz3vTyvtsp/fQ26z9mNYxosD9rWqcx+Z1Hdf5B8/32Mwh/9jPOde369QPMCW4P5il1bb1zOuz+QWiQRp5biJ60rOV4bi5OXBT21NhDX25tT38rFqXRmbBsInYiLumL4EiOg3KglpPLA0W5Qo6g2Rae52U7VH0Yuow3hfEi/uenwJGd8nmZ13IsoIMDDq+2UJVTVLbU2dOxnNb1pPUbdrl9V+BB65wZzeZv35lCt0nX7yDGm6ydIMe1seXoldZ1iyrYJf5s4Kvo/aB0rbU6eYPOP9z22c1cQH4r4eOJ4necq9qS9cvVWEmm76eB3K3Pmyn7pbau/peO2f0v0UCNPLdAXldW397L2kxP1u0ft7aV7tsG+7uxKI3OZNVn/2ltMn2Jmej+gRMoB0ROK89Rl/uvW5av2w6vYLBjmUq8chevnWXfZ+cDnwTwHQcTjMfwDn9cNvS6jbp+qWxMy/3W7dRWfOvxS81frvgDgnT+gX56mzmhcmZ849Er3NtFT742DmJcU31j4ec/q7m8bHUAKxl+YX1vzgbzqXV36/Y/x8++94/edn7Hua4dP+MFK87l4/eftGRns4A84ny4OzsbJytBjm+Kkei+OFp5b5QmXM7HDnRLvKF7nK7crY5fOaoD6G8gkxVR1ymXHXqk7w68qCaezDyJy+9G0p5FiSftmSJMboaRyjyLV1fikRm8mALOE6RN1P3S64oEUScwt7NJYuqaB6yLi9eYZ0/r8LCQTqc1bp5hPvDW1LU7jl+CuoJFPx6CtANtT7vf3m4ab/186SzrP2fXsSWD+1wH+XPZlZVrXllklX82Id9xQuVHzgb67QwDuKwv+rjK72V5ycN9s1hQdsXRbP9Mr7Ktnf2zcDkf88pI2zJ6Jn8UpjV1A9+0Ut3f10EdXlauQ1V/EHqKPG0/KLrtoHn8CQccDNCXeWDBCtzsogqmbvrmdz/p0NldZ0uvbRszPrjVuG3lU9b4ilesS0rftC6aF0dgty5m3696eZF564pnjOdrb+f2gY4f/I7VfMa0lzo9bev6titw0DR4AHBl+QprXPHb1oVz15njSt6pubRktXXdwhLznjceNlYnf0zr8Du2/NnBf9v+/NV/m376gb/bELj9YjbYM/d39s88mh0ZPmvuRTsTdX0MhGT63FiURleK/z97V/PaWBXFI4gbQd3pwo0giIooKqJL1yq4cCHiWvwDxJWC9iNT/xU3bmyazozT2bhyoeOYpO1MXQw6U+t8tE1eSgkS8xs4cOfHeee8k9wpL5ALP17evefcez7veU3fe7kyfDZ3IclRuCOoQcEPb44bveE7kQ13WlvUseBH7HjWBT8aB2dV8GP29pH7orDuBT9X3uAvZ/wFPUvRv7Q7/O7WYf5ijwuJSRFextfzno65sPhaf84abr5A8ZkVre7wbcE0vHyeogrvPAGvLwbSc8um0/pjnmyTW9ZZ7Eafs8R6zhzzx/Ova8XyPMQZ7yncF4kbPL6Le29mwdbucO2f49Ha7WE+/Lw3XGv3Bp+w3g8zbhZ3689R+74zfgyO9oCkbneGb6XQaARCw8AYB5fwMl0KK3GFF0fqU+XU9NBk0uSn+UknGguC1lf1i/jJ4mF7Mh/zan7QbMBzaPpY/kvpLR28zZx1Yj6S09S7jEbAsli2lHG8npTtw3HAvpHPlnw0TrDtwzB0IrDv4mvLGl4+0XgIvKdwH8/vFUPcaKsVctynM0ETR60/7ftpUvT/Phxx4T4nuFuMmtKvjad9O/unTchk6E32JRpVbx8b28cvNBZtPhquzqoUI2xQ69vFmyk0GoHQMDDGm5PwMl0KClpVNhypT5VT18OXCeD5eV0es+zAc9D6qn4RP1k8bE/mY17ND5r8PIemj+W/lN7SgTdvzxbM5/mG44XBsZnCsiWPyyabrlMWh56OrGckVrwYsWKa6aP7CdsFx3hM++A9Rfrks5eLHG+4Zwdf7UshT4EneXA0+s8J3/mdorl3cNpEcVewiqOHG4ejZnu7vzTBu5r9BGw/pon6Uey2eAnPnLR25+h5OGwacAJt9oo3BBF+bUzmEWhBa/Hn0inAm3VttkNcRub117LoInzMP40NHqafYvP78RmRRStes9q4rBjmjEePLkpr9eUH+0zPqZSG5LLy830u7jj3oNH+cuNk9eAYBT6G/QnPpWvFaqtbfOjp7dlmWn9c2Lv7ZGPR6t3G4/Ej653Ba+LsKNjp7W7xuqCMh2k8OgEHJ58HYK4VmDs72JYpLLt7enlrVZEpwsf8ZT711js7xO3DsRmxJ5/HbRyPodw2iMej71+SMzu8nNJzxgd+3wIFOwcu7hSr3f3Tldv90cphMVrRCjz6BSj2lyfFfqPb/7iK3h7NtDmIG78bi1bvtnll/Diev49AAsOn9YGLDQGvIX1RuWz58uOs1wKq0pF9s+vEdi/rIxlMXh6vgR9UOaexLfjz+z2/jqJXrlzTaPPbIb4udEzHRXdGNd/1P2p1+0v42Wqg3e2vAHIexYXtYvn3myfL+0ej5XvFfypuTsa2dotl3EAYs4+eo7PY/Mer/Rcbi1bvdvHq4On2H4NXcyFNkio0eDpAwHTSZ8yXXe7oWnWXie2bD3E5cvtzFtswzzzbNqeNWLe6yzlrTpXtO4zK+dgt3sNLtVD4c+Ly9WLpt79Olv7893Tp1tFo6c6k2F8/OF0+3yu+xfs+onqX6Tyr/be2xo82Fq2+bXP75Dk4OoL13uAVQBvjIPJoMI+gbA2m9eQiOhd20vuIrDWrTKSbKRNjdp38taz12Z9MF5GD7ROVWXhy6Ridx5jb5IvKmtoowpc71zzaqnJG7a3HHu8/PiJ7BJ7Rb3UGX+BmPqCsiPM4j5nj9zH4Es/aa/pG9hLWkXkjPm5du/NEY9Hq21qd/ktesONNSoCcT4LwZUD6vKJt0WAOQbqezJ/Sa+syj4DoXHgbGsuZQtZiWDbUaX2ZPL3YFryGB9Ypuhb3p2PsT42G5yZeM44iPmcfT6ujQM41ePOwDRgpX1TeKvloyeHNL/DyhfW2fOnr5ecbxw+vw3Fj+UD6mN/LXXzF3+4WX0vhZmx0+t8Axpg6jtf64v/1+Bod69jx5est9DJW1eYa3Xpn8Exj0erZ8Ot4VRIHFwWAOD2S6Pq4DwowdYPReFJ4MkRkgf4Cno/HAVmb+dN5U7tWkZMKvkEbK/jMH9n8Me4VfIZGk9o2qgfTVfWxbWu/EDK96MGIFHzhYUT8GblAsHKnDJZPBZwHZTGigcc4l6x882zNKNOd+zlPOX9L9zDcDIeX4HSLr7iI41gFDxT6zuBTPH3BOkR1BrTclaMXm2V0+Ma4sWj1bD/8eu8pbXOxih1gbQw8D8OaS+uz1tXGmMaXwQduRhHgXEtsphEZNH4ZT2mryGlcbbu2YJ4Iv+FPd7PU7JDy8zg+R+WQcab14Nna0kXbMFlPgWaXsvmZl+PJyy9NrqjfWddobHFss0xeHlr+YLnKcmjaixfLF5bs3r6Gv5zv/5ZGr/gMP7SVFnT8z58hY7hQaHeKz1u94gP8f73Mh5Fc93ztxWbKr/kFT341Fq1+DV+/qBsMFzvB/+2dy+pkVxnFC8QringbeBdF8V18Bif6dplJkjYXIS+QiYZO0gZx4ExBkpbudvbXD7Lh8OOctfY637E8Hc6GRXXt737bu6iufxXoa3B8s7a0Pq/L+ZjgzSdPfzmwZoc8Tn6A+oL4Gry5PPZiMEeKTj8aebDo5NrFqXrGyRJqHnL05xWwtfS2fc29HfL14eqgQF6+cPj0V+Z+9enX8/760eNnv/nv5f7b+ne9XV+0+iyAf3GR90Q65+xN92K03jm+Xet86/X3X/y4ClhfizhQzx3c5ahAO+5iVHbpd3KBM+4kB0mcA9yfyefgV3y05XTO6iC9sPa8k/OtfNIP7iWxqPpQjlA20v4PciTlgzpZvaQ5n2AziiOJV9WR8gqqbt16oLdsHISjp7Ob9pnKp5bxL4LqnePbtc63Xv/g6S+qWeqxMJ6Pvbfe/+Tn3C+oi43yxNA3eKhrSedzNhv9VqANBSVfYIwqdvrOeAjaUbExB7Q3Cxc/97dim6nBkB/wPUAfvD3kQ9ZZ6VB25l7geXlCyTM29J6sC3uyoPJNe7SZzBtlnB36VZjNH/10s5q88GceVQw8WwklR92qv6BvehbdWafg5vH6IZ0Trvo5QzYam66+cpeHxNohQyzlCdrYuiiJteZUvhNbl/EsGDNzNOs3dQL2sF3mkTyMdxYuh0vbBHM79ii3jJdxKF/YM9RDuBjYo4SwI3uRPIIm6+PkOZ8j36ouzPkyhpn6DnBfQPSEh55tnz/GoPxWMtTNvLuZIQ/BftuqreqvZDbcTFMHMav71SfPv3+71rnWq+8+fOXRex//rMBGrz0FxZvK0raX83DyTqezncXZR6Jf0Bs2+/2w18+kTmk/7Y0p65l+/fbOXqD7MPRt5Pnt2mr40ToHZu0k8ffr2tdd/1V8u9YJFj6h/9qf//3TAgtWewqKN5FNbCcN6+SdTmc7i7OPRL+gN2z2+2Gvn0md0n7aG1PWM/367Z29QPdh6NvI89u11fCjdQ7M2nHx9/08Xvf1y3knW68+efrt33/w4ieF+tvJJbb2BrgPgG8fOjq6vlBW0T1/H4HuU9js5+P+dSYUXxBz7KeTdzL37A+FHn+/p3I999cFuaatfr6PnKFHHz188Xat86z6Dv1666XAYm3tDXAfAN8+dHR0faGsonv+PgLdp7DZz8f960woviDm2E8n72Tu2R8KKX9/Jvt67t3nkGva6uf7yBmqH2W7Xes8660Pn33v7ccvflRgsbb2BrgPgG8fOjq6vlBW0T1/H4HuU9js5+P+dSYUXxBz7KeTdzL37A+FlL8/k3099+5zyDVt9fN95Axd36l/svXme89/uNUAg0bUPmgSe14U0B5oUq7rF+MccHkgP/S3Dn/qT2LrgPEouPwxxqQX+v3kYyRm5oFw8gO9Cz+PMaiblWdMCp3eU/Y6usRsW/tpzWd8U/b5XPns/ezXJ52jNx5/8s3btc6x6gMVj/74/AdLsGCkFxQt4Jd2u7S+X14398mv6MJOLN+rkdczCyeLvSjv/X7KY0z0zMr3e8bH6PaIbh8EuiMcqXdPXWftpj1OKL3pXBAJPYe3X58Ru13rHKt+s7j+VnKg3t6vx2URx36BdO5vgbrWwOaBPUHTvhKQhZz3ScmTn3TmjntK3sVK38iTg755uPyJvEubrm6q55Le44uJNT2il6w89aR0MatShjESSS+kWNOjwLq4/GzpT2dVxZz0q5bxs8r9dC5Uv/JSVnEXjjgrri/fOdGqT1Aui/bG+8++y6Ec+wXSub8F6loDBx/2BE37SkAWct4nJa8Osa3cJYcgfSGgE3HlgE0Llz+Rd2nT1U31XNZ7/sWE6yVeRqqmKV3MqpRhjETSCynW9CiwLi4/W/rTWVUxJ/2qZfyscj+dC0JdykPe5bDTH/Wh8Nu1zrFe+dvDl7Mmz9G48AWt62v/wi+IQ8QOJX0Zj0pH/cjREi6+IdfB/+LCTw/ZXj95XmeLMQQIesLTG7N6igu/k7vumXTche91p34GF76dN8oIO4fB9fLtWudYdeHXK7Al6iKpIg3Uc/J4UJ/XtfZKf4umfe375ewOQB780A2b9AX01VzU22MDs/F1aoeYLJysyoGqaaefEl7yVN5FjBZZT3h6kKuojsm8pDiy9/I597Oa96LXnfqp+hzP7bxRRtkZF3WQx7hHrgv/RKu+VndcIAOjcAO4aAJAn9G1tEle0rSvfb+c3QHIgx+6YZO+jEel49FH//rOwGx8ndohJgsnq3Kganp0PxHOFmMIEPSEpwe5iuqYzEuKI3svn3M/q3kvet2pn6r3kl7kPnWu9Vaey7xHrt/FP8mqL0Woy0NdJKTXpy4HSCOo0/EskdC43/fL2yUdz62MsCd1JLlPc6J98nCye/Le7aeEl/2d6mFtfE94nkQOfmzGQSS9kOL43uvPelJX8MS6O+eQOwddH2/py87vfs1eeXj43O1a///1zuO/f1Vd6IU1+h8+ePot0tKD0Nnt0vp+ed2ggV/LcI/yRJJL6m1A+ORjTWIArVHvjI/+VG8vsUdPJx7ydPI7ZtXVsdsLue6+vb268j7KeVI/VX1VLpSeUXvS2d/ev37Nrgv/JKsufB4O9UUJS4AuD8MtXuiJsCavfHD79GuPbsqTd0Yf9xhrqht8kl/RkpoQ9If0xKbqmaS29E30l8kp6US/Dqw5c61q4GIAr5hx77/QYeNu2LKxMuYcfj5Tn2f6ZI33eF/zfJFH6VC5uC78k6x6S39ZtNf+9PE3iGUjLvfqkY2tdIkLQh7Wyo+xTxr5hx5iVveAkyco4+Ja5jXRvaVrKwdKF+uD5+APAN20SX9U7PTvKB9Uj2pbvg4+bt+7rheXNOpS/tIW42ccyQwo3U7OzZyjK9AW91TOgx6RaOQT9vp1XONL/d3ScV34J1l14btBZqHr53S5T1BXyaxhZjBdwyX8RKrbyRMV49t/+efXlzlj/LQNWpTnwgxfQkOtwJ9hrf4qB/Xcofuig355/twOwTrv6fXkApntXVUj7MUxK1tqfgr9Cz8HY3a+8nwUODQGp29udn0/JrWnfH3B2+1aft3jU/rpgVkXWEEdQMS4+AgxzFavP8z66F4ujJOxq1wlQ6V4OzHT524+WX8V//LC78ZGWRUjcUQ+Cca5R1en5umsEh39SQ4ErX1ZrvG7ft268N3s9me0X0vGRD8ZJ/yC3FxvXhf+CRb/Dl+9cq89As2/yesOkKGDcHoJ8LSh8pH6yVhV/JRz/gw43zsx02fBa/1K4y/43srjItyF382nO4j36lL01Cfm3qEzU0kOZs4I7oEO6Fn2/epnkHxp/inbAXOs5pn7qi/S3rze0j/JeuevD1+qny9MsCx8Kkf0beSy9CGh7/UljUv5rkG5Pnq689ySlvH0/eKe87+T/xn+pM5H18n3bh8uHiLopXju99qnzBE5uNes+VhzOu3Uj7TdrnWP5b9L/3cf/uNrCZaFTOTWGmbGBvcdv/PP8bBxO/mhnuWekyNtFqmfSd1SG0luk/x0/VB2eRi63unknzaO6m3uz/rlL/x8JrS/+YWvaiFg+V0/Mnbq4+wmyGua11L1EeNkrFs8s/m9LvyTrFceP3yh/jRvDfWBvjWAB/vbtK3GXOMnnfK0M+ikOf8J2oEOAR2n8nNLhjopM1s3Vw8Xk4pnQNlUdV3yKhui/hHyuvke79hU+XS9uVUr6iK/88eBcefzlNskgjzL2s3UVs2l6N3DfOqcRS6/5AlmEDo07fqmPbvOceHXh/rWULT0wndY6k8P8S2ftnwfSA/rLV3wwfo4A+baDTx9ZIyk0Q7h4tmC0g0dtgbU2YWq4Qz/Wq6TQ5xQdmb6g1B1FnFEvdmth8hXDNX/aW/SF+xJm40zVPaZ0GWRzJei098E14V/svXuuw+fVwdSfahvDRgoA3/50hZ53MFLuYGxL3RbP1U+ljLMC/XQtssNfZ7FVo1AA/86ZvQrKH2Uz2k51vLqelP5L2KycD0qZGxvU4+rW9Jj2fz7F0wpnO7ho3sh4HLuetb5yLwT5BM0WXOlv4u980ue27XOserPJVSB60N9W8gOCd+U1D2gLkDKOv/JkzY5dS1lmBPqoW2XH/o8i636gDZdYyKpvdBnMds/Cdby6i5P5T/2Ip9cj5Iv6e21+NTcitpE9Xe1E7PW7gvWWPnG/CEmeaakvqezVYCvUpfS34XQGc3o7VrnWPVhimVx6kN8S6w1Uv03QKHos40zdPUHw8s6nWmTB7SWbaIr18hRFD+R6F72WqIHMhadGJIL3yPPO+cxwZ44qCPpx7QuvX70OpWfTm/HvqiX7GPSsBcBOoP69vuL+7drnWPVhc8mcxgXfnAAiQHwthP95Pf6vB8BrWWb6Mp1cqR581x69HvDox8DaUq+mxvP57Enjhk/gt6TaPTj4WeN4+n3fF5r7DV0BvU9uL/qrrhd6xyrPkxRBRmo/9NfYkkjir4sMunL/aGL/OTbAmW5X/qVDa+XMh4unrUcdu0ov/O85jE6niNzqcAenbGt9kUskoY9gV7N0UuNvvFxpL23VpdunZ28guMbfjq9nX4NzlDwpOj3gqtjt5bXt+ydbKkLn7Q9jUp9Ofo2FC3lv5eOTLaP7sXSrZvjUXKfZbxMscLPSObMPjrc4cK35zPp987RdeG/JGsUNr3wCdecVXjwR82l/AIiG5Tp+eRzGOiW/ucxe6Q+e1/8YTAAOetT2o9qX8Uy2yseeS2I/sHt48h7wtsTsu1Ljwj4pN7Ej5fhwk/2Ozkgrq/VPdmqw1YNSdELHKaxP7AsMi94xU8aAXkrS1/JtxZfqoN8s/aUfkLxD5qjp5euyon3xQP8VreLdyD1MdHVB33y/UFaOgN5H/fj4b7qt4T3LGC8wVzKi9nVX/UDbQqdEZK5ogxxfcveyVYVRBW4XqEV2Ahjf6D2SaeuNX7uE1uyY1/J0IbyiWATJ7a27Cn9BPht/nlIQGYTKtcuN0O+eqgeHVQtqNvlPqkh952uHvo5KBw1P6I3D4HrVQLylvcMoK/uXCTUJezqz+cFN7/dfnay6lwlri/dOdmqgqwVFQe5PdQpNx4LbF7yps1H3YpGG2IgpF+JrS17Ql9knzTa5WNSN5UTF7+Cq4WLLb2kmY8TXPgyDtAa86d1FO4QVyz7MiGoi5zVZe0L7sJPLvPjL3w/y8T1//cnWbzwq3Ap2KAJbyG3kcv29fWhhuWMCPxs6+rYuZeP9+rrI2IGrQGt82Xo45cB6VywZzRvfi4Tae8Rn6X/v/8PvUlhVDieagUAAAAASUVORK5CYII=";

  function bakeLogo(dim) {
    if (logoCanvases.has(dim)) return logoCanvases.get(dim);
    const off = document.createElement('canvas');
    off.width = dim;
    off.height = dim;
    const octx = off.getContext('2d', { willReadFrequently: true });
    octx.imageSmoothingEnabled = false;
    if ('webkitImageSmoothingEnabled' in octx) octx.webkitImageSmoothingEnabled = false;
    if ('mozImageSmoothingEnabled' in octx) octx.mozImageSmoothingEnabled = false;
    if ('msImageSmoothingEnabled' in octx) octx.msImageSmoothingEnabled = false;

    if (logoLoaded && logoImg && logoImg.width > 0) {
      octx.drawImage(logoImg, 0, 0, dim, dim);
      const imgData = octx.getImageData(0, 0, dim, dim);
      const data = imgData.data;
      for (let r = 0; r < dim; r++) {
        for (let c = 0; c < dim; c++) {
          const idx = (r * dim + c) * 4;
          const a = data[idx + 3];
          if (a < 64) {
            // Light Theme: Crisp alternating white and slate-100 checkerboard
            const isEven = (c + r) % 2 === 0;
            data[idx] = isEven ? 255 : 241;
            data[idx + 1] = isEven ? 255 : 245;
            data[idx + 2] = isEven ? 255 : 249;
            data[idx + 3] = 255;
          } else {
            data[idx + 3] = 255;
          }
        }
      }
      octx.putImageData(imgData, 0, 0);
      logoCanvases.set(dim, off);
    } else {
      for (let r = 0; r < dim; r++) {
        for (let c = 0; c < dim; c++) {
          octx.fillStyle = (c + r) % 2 === 0 ? '#ffffff' : '#f1f5f9';
          octx.fillRect(c, r, 1, 1);
        }
      }
    }

    return off;
  }

  function getLogoCanvas(dim) {
    let cv = logoCanvases.get(dim);
    if (!cv) {
      cv = bakeLogo(dim);
    }
    return cv;
  }

  // CAD Pixel Grid Lines:
  // Whenever cells reach visible size (unitPx >= 3.5), overlay subtle semi-transparent grid boundary lines.
  // Guarantees every single square in 1,048,576 matrix has crisp, distinct boundaries even in large flat-colored regions.
  function drawPixelGridLines(ctx, gridDim, pitch, zoom, camX, camY, cvX, cvY, cvW, cvH, dstX, dstY, dstW, dstH, scX, scY, unitPx) {
    if (unitPx < 3.5) return;

    const minWx = camX - (cvW * 0.5) / zoom;
    const maxWx = camX + (cvW * 0.5) / zoom;
    const minWy = camY - (cvH * 0.5) / zoom;
    const maxWy = camY + (cvH * 0.5) / zoom;

    const cStart = Math.max(0, Math.floor(minWx / pitch));
    const cEnd = Math.min(gridDim, Math.ceil(maxWx / pitch));
    const rStart = Math.max(0, Math.floor(minWy / pitch));
    const rEnd = Math.min(gridDim, Math.ceil(maxWy / pitch));

    const yTop = Math.max(cvY, dstY);
    const yBottom = Math.min(cvY + cvH, dstY + dstH);
    const xLeft = Math.max(cvX, dstX);
    const xRight = Math.min(cvX + cvW, dstX + dstW);

    if (cEnd <= cStart || rEnd <= rStart || yBottom <= yTop || xRight <= xLeft) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(cvX, cvY, cvW, cvH);
    ctx.clip();

    // Subtle hairline scaling with zoom level
    const t = Math.min(1.0, Math.max(0.0, (unitPx - 3.5) / 14.0));
    const darkAlpha = 0.08 + t * 0.16; // 0.08 -> 0.24

    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(15, 23, 42, ${darkAlpha.toFixed(3)})`;
    ctx.beginPath();

    for (let c = cStart; c <= cEnd; c++) {
      const sx = Math.floor(scX + (c * pitch - camX) * zoom) + 0.5;
      if (sx >= xLeft - 0.5 && sx <= xRight + 0.5) {
        ctx.moveTo(sx, yTop);
        ctx.lineTo(sx, yBottom);
      }
    }

    for (let r = rStart; r <= rEnd; r++) {
      const sy = Math.floor(scY + (r * pitch - camY) * zoom) + 0.5;
      if (sy >= yTop - 0.5 && sy <= yBottom + 0.5) {
        ctx.moveTo(xLeft, sy);
        ctx.lineTo(xRight, sy);
      }
    }
    ctx.stroke();

    if (unitPx >= 8.0) {
      const lightAlpha = Math.min(0.24, Math.max(0.05, (unitPx - 8.0) / 16.0 * 0.22));
      ctx.strokeStyle = `rgba(255, 255, 255, ${lightAlpha.toFixed(3)})`;
      ctx.beginPath();
      for (let c = cStart; c <= cEnd; c++) {
        const sx = Math.floor(scX + (c * pitch - camX) * zoom) + 0.5;
        if (sx >= xLeft - 0.5 && sx <= xRight + 0.5) {
          ctx.moveTo(sx, yTop);
          ctx.lineTo(sx, yBottom);
        }
      }
      for (let r = rStart; r <= rEnd; r++) {
        const sy = Math.floor(scY + (r * pitch - camY) * zoom) + 0.5;
        if (sy >= yTop - 0.5 && sy <= yBottom + 0.5) {
          ctx.moveTo(xLeft, sy);
          ctx.lineTo(xRight, sy);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  function renderDrawList(dl, frameOut) {
    if (!dl || !dl.commands) {
      setFill('#f8fafc');
      ctx.fillRect(0, 0, width, height);
      return;
    }

    // Fast clear with clean studio light background
    setFill('#f8fafc');
    ctx.fillRect(0, 0, width, height);
    cachedFont = '';
    cachedFillStyle = '';
    cachedStrokeStyle = '';
    cachedLineWidth = -1;

    ctx.imageSmoothingEnabled = false;

    const gridDim = (frameOut && frameOut.grid_dim) ? frameOut.grid_dim : (window.moon_state ? window.moon_state.grid_dim : 256);
    const zoom = (frameOut && frameOut.zoom !== undefined) ? frameOut.zoom : (window.moon_state ? window.moon_state.zoom : 0.075);
    const camX = (frameOut && frameOut.cam_x !== undefined) ? frameOut.cam_x : (window.moon_state ? window.moon_state.cam_x : 5000);
    const camY = (frameOut && frameOut.cam_y !== undefined) ? frameOut.cam_y : (window.moon_state ? window.moon_state.cam_y : 5000);
    const pitch = 10000.0 / gridDim;
    const unitPx = pitch * zoom;

    const cvX = 48.0;
    const cvY = 22.0;
    const cvW = width - 48.0;
    const cvH = height - 22.0;
    const scX = cvX + cvW * 0.5;
    const scY = cvY + cvH * 0.5;

    const dstX = scX + (0 - camX) * zoom;
    const dstY = scY + (0 - camY) * zoom;
    const dstW = 10000 * zoom;
    const dstH = 10000 * zoom;

    // Draw clean white matrix artboard with subtle shadow
    ctx.save();
    ctx.beginPath();
    ctx.rect(cvX, cvY, cvW, cvH);
    ctx.clip();

    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.08)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillRect(dstX, dstY, dstW, dstH);
    ctx.shadowColor = 'transparent';

    // 严格 LOD 互斥对齐：
    // 当 is_vector 为 false（宏观全景）时，渲染烘焙位图以保证微秒级帧率；
    // 当 is_vector 为 true（进入局部高精视距）时，MoonBit 实时输出纯矢量节点与 CAD 网格，宿主层绝不绘制底层烘焙位图。
    // 两者状态在每一帧 100% 互斥互补，彻底杜绝空白死区与贴图穿透！
    const isVector = frameOut ? !!frameOut.is_vector : false;
    if (!isVector) {
      const baked = getLogoCanvas(gridDim);
      if (baked) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(baked, 0, 0, baked.width, baked.height, dstX, dstY, dstW, dstH);
      }
    }
    ctx.restore();

    let gridLinesRendered = false;
    const cmds = dl.commands;
    const len = cmds.length;


    for (let i = 0; i < len; i++) {
      const cmd = cmds[i];
      if (!cmd) continue;

      switch (cmd.$tag) {
        case 0: { // Rect: cmd._0: rect, cmd._1: color, cmd._2: radius
          const rect = cmd._0;
          const color = cmd._1;
          const radius = cmd._2 || 0;
          const colorStr = getColorStr(color);
          setFill(colorStr);

          if (radius <= 1) {
            // Batch consecutive rects of identical color into a single fill call
            if (i + 1 < len && cmds[i + 1] && cmds[i + 1].$tag === 0 && (cmds[i + 1]._2 || 0) <= 1 && cmds[i + 1]._1.r === color.r && cmds[i + 1]._1.g === color.g && cmds[i + 1]._1.b === color.b && cmds[i + 1]._1.a === color.a) {
              ctx.beginPath();
              ctx.rect(rect.x, rect.y, rect.w, rect.h);
              while (i + 1 < len && cmds[i + 1] && cmds[i + 1].$tag === 0 && (cmds[i + 1]._2 || 0) <= 1 && cmds[i + 1]._1.r === color.r && cmds[i + 1]._1.g === color.g && cmds[i + 1]._1.b === color.b && cmds[i + 1]._1.a === color.a) {
                i++;
                const nr = cmds[i]._0;
                ctx.rect(nr.x, nr.y, nr.w, nr.h);
              }
              ctx.fill();
            } else {
              ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
            }
          } else if (ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
            ctx.fill();
          } else {
            ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
          }
          break;
        }
        case 1: { // RectStroke: cmd._0: rect, cmd._1: color, cmd._2: strokeW, cmd._3: radius
          const rect = cmd._0;
          const color = cmd._1;
          const strokeW = cmd._2 || 1;
          const radius = cmd._3 || 0;
          const colorStr = getColorStr(color);
          setStroke(colorStr, strokeW);
          ctx.beginPath();
          if (radius > 0 && ctx.roundRect) {
            ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
          } else {
            ctx.rect(rect.x, rect.y, rect.w, rect.h);
          }
          ctx.stroke();
          break;
        }
        case 2: { // Circle: cmd._0: center, cmd._1: radius, cmd._2: color
          const center = cmd._0;
          const radius = cmd._1;
          const color = cmd._2;
          const colorStr = getColorStr(color);
          setFill(colorStr);
          ctx.beginPath();
          ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 3: { // CircleStroke: cmd._0: center, cmd._1: radius, cmd._2: color, cmd._3: strokeW
          const center = cmd._0;
          const radius = cmd._1;
          const color = cmd._2;
          const strokeW = cmd._3 || 1;
          const colorStr = getColorStr(color);
          setStroke(colorStr, strokeW);
          ctx.beginPath();
          ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 4: { // Line: cmd._0: p1, cmd._1: p2, cmd._2: color, cmd._3: strokeW
          const p1 = cmd._0;
          const p2 = cmd._1;
          const color = cmd._2;
          const strokeW = cmd._3 || 1;
          const colorStr = getColorStr(color);
          setStroke(colorStr, strokeW);

          // Batch consecutive lines of identical stroke & color
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          while (i + 1 < len && cmds[i + 1] && cmds[i + 1].$tag === 4 && (cmds[i + 1]._3 || 1) === strokeW && cmds[i + 1]._2.r === color.r && cmds[i + 1]._2.g === color.g && cmds[i + 1]._2.b === color.b && cmds[i + 1]._2.a === color.a) {
            i++;
            const np1 = cmds[i]._0;
            const np2 = cmds[i]._1;
            ctx.moveTo(np1.x, np1.y);
            ctx.lineTo(np2.x, np2.y);
          }
          ctx.stroke();
          break;
        }
        case 5: { // Text: cmd._0: pos, cmd._1: text, cmd._2: fontSize, cmd._3: color, cmd._4: fontFamily, cmd._5: fontWeight
          const pos = cmd._0;
          const text = cmd._1;
          const fontSize = cmd._2 || 14;
          const color = cmd._3;
          const fontFamily = cmd._4;
          const fontWeight = cmd._5;
          const colorStr = getColorStr(color);
          setFill(colorStr);
          setFont(getFontStr(fontSize, fontFamily, fontWeight));
          ctx.textBaseline = 'top';
          ctx.fillText(text, pos.x, pos.y);
          break;
        }
        case 6: { // Clip: cmd._0: rect
          const rect = cmd._0;
          ctx.save();
          ctx.beginPath();
          ctx.rect(rect.x, rect.y, rect.w, rect.h);
          ctx.clip();
          break;
        }
        case 7: { // ResetClip
          // Render CAD pixel grid lines directly on top of the matrix before popping workspace clip,
          // ensuring grid lines are on top of cells and under CAD rulers.
          if (!gridLinesRendered) {
            drawPixelGridLines(ctx, gridDim, pitch, zoom, camX, camY, cvX, cvY, cvW, cvH, dstX, dstY, dstW, dstH, scX, scY, unitPx);
            gridLinesRendered = true;
          }
          ctx.restore();
          cachedFont = '';
          cachedFillStyle = '';
          cachedStrokeStyle = '';
          cachedLineWidth = -1;
          break;
        }
        case 8: { // LinearGradient: cmd._0: rect, cmd._1: p1, cmd._2: p2, cmd._3: col1, cmd._4: col2, cmd._5: radius
          const rect = cmd._0;
          const p1 = cmd._1;
          const p2 = cmd._2;
          const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
          grad.addColorStop(0, getColorStr(cmd._3));
          grad.addColorStop(1, getColorStr(cmd._4));
          ctx.fillStyle = grad;
          cachedFillStyle = '';
          const radius = cmd._5 || 0;
          if (radius > 1 && ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
            ctx.fill();
          } else {
            ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
          }
          break;
        }
        case 9: { // BezierCurve: cmd._0: p0, cmd._1: p1, cmd._2: p2, cmd._3: p3, cmd._4: color, cmd._5: strokeW
          const p0 = cmd._0;
          const p1 = cmd._1;
          const p2 = cmd._2;
          const p3 = cmd._3;
          const color = cmd._4;
          const strokeW = cmd._5 || 1;
          setStroke(getColorStr(color), strokeW);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
          ctx.stroke();
          break;
        }
      }
    }

    if (!gridLinesRendered) {
      drawPixelGridLines(ctx, gridDim, pitch, zoom, camX, camY, cvX, cvY, cvW, cvH, dstX, dstY, dstW, dstH, scX, scY, unitPx);
      gridLinesRendered = true;
    }

    const cmdsEl = document.getElementById('telemetry-cmds');
    if (cmdsEl) {
      cmdsEl.textContent = len.toLocaleString();
    }
  }

  let stepFn = null;
  let lastFpsTime = performance.now();
  let frameCounter = 0;
  let fps = 60;
  let kernelTimeRolling = 0.25;
  let renderTimeRolling = 0.40;

  function syncHtmlControls(frameOut) {
    const gridDim = (frameOut && frameOut.grid_dim) ? frameOut.grid_dim : (window.moon_state ? window.moon_state.grid_dim : 256);

    // Sync Dimension buttons
    ['128', '256', '512', '1024'].forEach(d => {
      const btn = document.getElementById(`btn-dim-${d}`);
      if (btn) {
        if (parseInt(d, 10) === gridDim) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      }
    });

    const panelBtn = document.getElementById('btn-panel-toggle');
    if (panelBtn && frameOut) {
      if (frameOut.show_studio) panelBtn.classList.add('active');
      else panelBtn.classList.remove('active');
    }
  }

  function updateNodesTelemetry(frameOut) {
    const gridDim = (frameOut && frameOut.grid_dim) ? frameOut.grid_dim : (window.moon_state ? window.moon_state.grid_dim : 256);
    const totalNodes = gridDim * gridDim;
    const nodesWord = T('逻辑节点', 'nodes');
    const nodesEl = document.getElementById('txt-nodes');
    if (nodesEl) {
      nodesEl.textContent = `${totalNodes.toLocaleString()} ${nodesWord} (${gridDim}×${gridDim})`;
    }
    const throughputEl = document.getElementById('telemetry-throughput');
    if (throughputEl) {
      throughputEl.textContent = `${totalNodes.toLocaleString()} ${nodesWord}`;
    }
  }
  window.updateTelemetryNodes = updateNodesTelemetry;

  function loop(now) {
    frameCounter++;
    if (now - lastFpsTime >= 500) {
      if (!document.hidden && now - lastFpsTime < 2000) {
        fps = Math.round((frameCounter * 1000) / (now - lastFpsTime));
        const fpsEl = document.getElementById('telemetry-fps');
        if (fpsEl) fpsEl.textContent = (Math.max(1, fps)).toFixed(1);
      }
      frameCounter = 0;
      lastFpsTime = now;
    }

    if (!stepFn) {
      stepFn = getStepFn();
    }

    if (stepFn) {
      // Step with camera pan and zoom delta
      const curPanX = panDx;
      const curPanY = panDy;
      const curZoom = zoomFactor;
      const curMode = requestedMode;

      // Consume one-shot deltas
      panDx = 0;
      panDy = 0;
      zoomFactor = 1.0;
      requestedMode = -1;

      // Consume the input events collected since the last frame
      const curText = pendingText;
      const curKeysPressed = keysPressed;
      const curKeysReleased = keysReleased;
      const curMods = modFlags;
      pendingText = '';
      keysPressed = [];
      keysReleased = [];
      modFlags = 0;

      const t0 = performance.now();
      const res = stepFn(
        mouseX, mouseY, isMouseDown, curPanX, curPanY, curZoom, curMode,
        width, height, curText, curKeysPressed, curKeysReleased, curMods
      );
      const dt = performance.now() - t0;
      kernelTimeRolling = kernelTimeRolling * 0.85 + dt * 0.15;

      const frameOut = res;
      if (frameOut) {
        window.moon_state = frameOut;
        if (typeof frameOut.navigate_url === 'string' && frameOut.navigate_url.length > 0) {
          window.location.href = frameOut.navigate_url;
          return;
        }
      }
      const dl = frameOut ? (frameOut.draw_list || frameOut) : null;

      const t1 = performance.now();
      renderDrawList(dl, frameOut);
      const dtRender = performance.now() - t1;
      renderTimeRolling = renderTimeRolling * 0.85 + dtRender * 0.15;

      // Mirror the engine's cursor request (buttons, sliders, window title bar)
      if (frameOut && typeof frameOut.cursor === 'string' && canvas.style.cursor !== frameOut.cursor) {
        canvas.style.cursor = frameOut.cursor;
      }

      // Telemetry updates
      const kernelEl = document.getElementById('telemetry-kernel');
      if (kernelEl) {
        kernelEl.textContent = `${kernelTimeRolling.toFixed(2)}`;
      }

      const renderEl = document.getElementById('telemetry-render');
      if (renderEl) {
        renderEl.textContent = `${renderTimeRolling.toFixed(2)}`;
      }

      const totalFrameTime = kernelTimeRolling + renderTimeRolling;
      const budgetPct = Math.min(100, Math.max(0.1, (totalFrameTime / 16.666) * 100));
      const budgetPctEl = document.getElementById('telemetry-budget-pct');
      if (budgetPctEl) {
        budgetPctEl.textContent = `${budgetPct.toFixed(1)}%`;
      }

      const budgetBar = document.getElementById('telemetry-budget-bar');
      if (budgetBar) {
        budgetBar.style.width = `${budgetPct}%`;
      }

      updateNodesTelemetry(frameOut);
      syncHtmlControls(frameOut);
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();

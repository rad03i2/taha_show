// Built-in portraits reference a local 10×10 sheet. Custom portraits are
// re-encoded without camera metadata and kept in the subscriber backup.
export function portrait(photo) {
  if (Number.isInteger(photo) && photo >= 0 && photo < 100) {
    const x = photo % 10 * 100 / 9, y = Math.floor(photo / 10) * 100 / 9;
    return `<span aria-hidden="true" class="av portrait preset" style="background-position:${x}% ${y}%"></span>`;
  }
  if (typeof photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo)) {
    return `<img class="av portrait" alt="" src="${photo}">`;
  }
  return '';
}

export const editor = `<div class="photo-editor">
  <span data-preview></span>
  <label class="btn soft"><span data-choose></span><input type="file" hidden accept="image/*" data-photo></label>
  <button type="button" class="link" data-remove-photo>إزالة</button>
</div>`;

async function thumbnail(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const {naturalWidth:w, naturalHeight:h} = img;
    const size = Math.min(w,h);
    if (!size) throw new Error('Invalid image');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0,0,320,320);
    ctx.drawImage(img,(w-size)/2,(h-size)/2,size,size,0,0,320,320);
    return canvas.toDataURL('image/jpeg',0.86);
  } finally { URL.revokeObjectURL(url); }
}

export function mountPhoto(form, initial, toast) {
  const pick = form.querySelector('[data-photo]');
  const clear = form.querySelector('[data-remove-photo]');
  const submit = form.querySelector('[type=submit]');
  function set(photo) {
    form.portrait = photo;
    const image = portrait(photo);
    form.querySelector('[data-preview]').innerHTML = image || '<span class="av empty-portrait">+</span>';
    form.querySelector('[data-choose]').textContent = image ? 'تغيير الصورة' : 'إضافة صورة';
    clear.hidden = !image;
  }
  set(initial ?? null);
  clear.onclick = () => set(null);
  pick.onchange = async () => {
    const file = pick.files[0];
    if (!file) return;
    pick.disabled = clear.disabled = submit.disabled = true;
    try { set(await thumbnail(file)); }
    catch { toast('تعذّرت قراءة الصورة. اختر صورة أخرى'); }
    finally {
      pick.value = '';
      pick.disabled = clear.disabled = submit.disabled = false;
    }
  };
}

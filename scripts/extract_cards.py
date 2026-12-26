"""Crop the individual portraits out of the photographed card sheets.

Usage: python3 scripts/extract_cards.py source/guess-who-aranda.pdf source/wild-card-mystery-cards.pdf
Writes public/cards/<batch>/<slug>.jpg and public/cards/cards.json (needs pymupdf, pillow, numpy, opencv-python-headless)
"""
import sys, json, io, re, os
import numpy as np, cv2, pymupdf
from PIL import Image, ImageEnhance

NAMES = {
 'grey': [["Rachel","Kate","Taylor","Luca","Calum","Kennedy","Noah","Kristian","Xavier","Violet","Bryant","Olivia"],
          ["Ava","Natalia","Sati","Milo","Kove","Addi","Asher","Ruby","Goldie","Atalia","Cillian","Krue"]],
 'red': [["Mags","Randy","Dina A.","Jonjie","Ninette","Ben","Jong","Thelma","Jay","Joey","Vicky","Claudine"],
         ["Lolo","Lola","Guing","Tony","Bill","Tina","Leo","Monette","Josie","Ricky","Ting","Desiree"]],
 'yellow': [["Logan","Nicole","Nick B.","BJ","Racini","Luisa","Pipoy","Dani","Nikko","Vince","Amica","Migs"],
            ["Johnny","Kristina","Issa","Kiko","Sancho","Kristen","Maddy","Ryan","Kit","Nicholas","Javi","Ally"]],
 'blue': [["David","Rasty","Myrabeth","Cathy","Scott B.","Rey","Rob","Jon Paul","Marvi","Reena","Scott G.","Jason"],
          ["Ebru","Jory","Kat","Luigi","Mich","Dina F.","Jamie","John Peter","Amica","Dino","Heather","Tessa"]],
}
ORDER = ['grey','red','yellow','blue']
ASPECTS = {'grey': 0.71, 'red': 0.83, 'yellow': 0.79, 'blue': 0.77, 'wild': 0.735}  # printed card width / height
ASPECT = 0.735
OUT_W, OUT_H = 360, 460
TOP0, PITCH_Y = 0.165, 0.277  # first row top and row pitch, as fractions of page height

def slug(n): return re.sub(r'[^a-z0-9]+','-',n.lower()).strip('-')

def page_image(page):
    xref = page.get_images()[0][0]
    pix = pymupdf.Pixmap(page.parent, xref)
    if pix.n - pix.alpha >= 4: pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
    return np.array(Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB'))

def runs(proj, thr, minlen):
    out=[]; start=None
    for i,v in enumerate(proj):
        if v>thr and start is None: start=i
        if (v<=thr or i==len(proj)-1) and start is not None:
            if i-start>=minlen: out.append((start,i))
            start=None
    return out

def find_cells(img, ASPECT):
    """Cards sit on a regular 4x3 grid; refine each cell from the cream card background."""
    H,W = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)
    cream = ((hsv[...,1] < 80) & (hsv[...,2] > 175)).astype(np.uint8)
    k = max(9, W//80)
    cream = cv2.morphologyEx(cream, cv2.MORPH_OPEN, np.ones((k,k),np.uint8))
    cream[:int(H*0.13)] = 0
    proj = cream.sum(0)
    xs = np.where(proj > H*0.03)[0]
    X0, X1 = xs.min(), xs.max()
    pitch = (X1-X0)/4
    # column boundaries: emptiest column near each expected gutter
    bounds = [X0]
    for i in (1,2,3):
        c = int(X0+pitch*i); lo, hi = c-int(W*0.04), c+int(W*0.04)
        zero = np.where(proj[lo:hi] <= proj[lo:hi].min()+2)[0]
        bounds.append(lo+int(zero.mean()))
    bounds.append(X1)
    cols=[]; cells=[]
    for i in range(4):
        seg = proj[bounds[i]:bounds[i+1]+1]
        on = np.where(seg > H*0.03)[0]
        cols.append((bounds[i]+on.min(), bounds[i]+on.max()))
    for (x0,x1) in cols:
        w = x1-x0; ch = w/ASPECT
        rows = cream[:, x0:x1].sum(1)
        for r in range(3):
            start = int((TOP0 + PITCH_Y*r - 0.05)*H)
            ys = np.where(rows[start:start+int(0.12*H)] > w*0.3)[0]
            t = start + (int(ys.min()) if len(ys) else int(0.05*H))
            band = cream[t:int(t+ch*0.4), x0:x1+1]
            bx = np.where(band.sum(0) > 3)[0]
            cx0, cx1 = x0+bx.min(), x0+bx.max()
            cells.append((cx0, t, cx1, int(t+(cx1-cx0)/ASPECT)))
    return cols, cells

def finish(crop):
    h, w = crop.shape[:2]
    if w/h > OUT_W/OUT_H:  # too wide: trim the sides
        nw = int(h*OUT_W/OUT_H); x = (w-nw)//2; crop = crop[:, x:x+nw]
    else:  # too tall: trim the bottom (shirt)
        crop = crop[:int(w*OUT_H/OUT_W)]
    im = Image.fromarray(crop).resize((OUT_W, OUT_H), Image.LANCZOS)
    im = ImageEnhance.Color(im).enhance(1.12)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    return im

def main(main_pdf, wild_pdf):
    cards = {b: [] for b in ORDER}; cards['wild']=[]
    doc = pymupdf.open(main_pdf)
    for pi, page in enumerate(doc):
        batch = ORDER[pi//2]; names = NAMES[batch][pi%2]
        img = page_image(page)
        cols, cells = find_cells(img, ASPECTS[batch])
        assert len(cols)==4 and len(cells)==12, (pi, len(cols), len(cells))
        # cells are column-major; names are row-major
        os.makedirs(f'public/cards/{batch}', exist_ok=True)
        for ci,(x0,y0,x1,y1) in enumerate(cells):
            c, r = divmod(ci, 3)
            name = names[r*4+c]
            inset = int((x1-x0)*0.025)
            crop = img[y0+inset:min(y1-inset, img.shape[0]), x0+inset:x1-inset]
            sid = slug(name)
            finish(crop).save(f'public/cards/{batch}/{sid}.jpg', quality=88)
            cards[batch].append((r*4+c + 12*(pi%2), {'id': f'{batch}:{sid}', 'name': name, 'img': f'cards/{batch}/{sid}.jpg'}))
    wd = pymupdf.open(wild_pdf); os.makedirs('public/cards/wild', exist_ok=True)
    seen=[]
    for im in wd[0].get_images():
        if im[2] < 400 and im[0] not in seen: seen.append(im[0])
    for xref, name in zip(seen, ['Will','Lenox']):
        pix = pymupdf.Pixmap(wd, xref)
        if pix.n - pix.alpha >= 4: pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        a = np.array(Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB'))
        cards['wild'].append((len(cards['wild']), {'id': f'wild:{slug(name)}', 'name': name, 'img': f'cards/wild/{slug(name)}.jpg', '_raw': a}))
    for _, c in cards['wild']:
        a = c.pop('_raw'); h,w = a.shape[:2]
        # raw wild image includes the black label strip; keep the portrait only
        g = a.max(2); rowsb = np.where((g>120).mean(1) > 0.5)[0]; colsb = np.where((g>120).mean(0) > 0.5)[0]
        a = a[rowsb.min():rowsb.max()+1, colsb.min():colsb.max()+1]
        hh = int(a.shape[1]/ASPECT); m = int(a.shape[1]*0.035)
        finish(a[m:hh-m, m:-m]).save('public/' + c['img'], quality=90)
    out = {b: [c for _, c in sorted(v, key=lambda t: t[0])] for b, v in cards.items()}
    
    json.dump(out, open('public/cards/cards.json','w'), indent=1)

if __name__ == '__main__': main(*sys.argv[1:3])

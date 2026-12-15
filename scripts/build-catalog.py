"""Build the editor's catalog from the public Fourthwall Platform API."""
import json
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path
import math
import re
from urllib.parse import quote
import subprocess
import time
import threading
import tempfile

BASE = 'https://api.fourthwall.com/open-api/v1.0/product-templates/'
LOCK = threading.Lock()


class ProductCopy(HTMLParser):
    """Keep the introductory copy, or a few features for specs-only templates."""
    def __init__(self):
        super().__init__()
        self.text = []
        self.overview = ''
        self.features = []
        self.in_list = False

    def flush(self):
        line = ' '.join(''.join(self.text).split())
        self.text.clear()
        # Fourthwall prepends seasonal delivery banners to the product HTML.
        if not line or re.search(r'guaranteed delivery|shipping cut-off|shipping \(US\)|^this product ships', line, re.I):
            return
        if self.in_list:
            self.features.append(line)
        elif not self.features and not self.overview:
            self.overview = line

    def handle_starttag(self, tag, attrs):
        if tag in ('p', 'div', 'br', 'li', 'ul', 'h4'):
            self.flush()
        if tag == 'li':
            self.in_list = True

    def handle_endtag(self, tag):
        if tag in ('p', 'div', 'li', 'ul', 'h4'):
            self.flush()
        if tag in ('li', 'ul'):
            self.in_list = False

    def handle_data(self, data):
        self.text.append(data)


def description(markup):
    copy = ProductCopy()
    copy.feed(markup or '')
    copy.close()
    copy.flush()
    return copy.overview or ' · '.join(copy.features[:3])


def fetch(path):
    with LOCK:
        time.sleep(.16)  # Respect Fourthwall's 100 requests per 10 seconds.
    data = subprocess.check_output(['curl', '--retry', '3', '--max-time', '40',
                                    '--compressed', '-fsSL', BASE + path])
    return json.loads(data)


def collect():
    page = fetch('page/1')
    total = page['total']
    entries = page['results']
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(fetch, ['page/' + str(i) for i in range(2, math.ceil(total / len(entries)) + 1)]):
            entries.extend(batch['results'])
        if len(entries) != total or len({p['productId'] for p in entries}) != total:
            raise ValueError('Incomplete catalog or catalog changed during pagination')
        return [compact(p, detail) for p, detail in zip(entries, pool.map(fetch, [p['productId'] for p in entries]))]


def mark_designer(record, html):
    # The public template API does not identify the embedded desktop designer.
    # Match only the product at the top of its catalog page, never related items.
    html = html.replace(r'\"', '"')
    start = html.find('"data":{"id":"' + record['id'] + '"')
    if start == -1:
        return False
    page = html[start:].split('"data":{"id":"', 2)[1]
    kind = re.search(r'"customizationType":"([^"]+)"', page)
    if not kind or kind[1] not in ('PRINTFUL_DESIGNER_READY', 'DESIGNER_V3_READY'):
        return False
    if kind[1] == 'PRINTFUL_DESIGNER_READY':
        record['desktopDesigner'] = True
    return True


def product_photo(detail):
    # The template list provides a small thumbnail. The first variant's
    # lead photo is its full-size counterpart, with its own signed URL.
    return next((photo['url'] for variant in detail['colorVariants']
                 for photo in variant.get('photos') or [] if photo.get('url')), None)


def base_costs(detail):
    """Available variants currently share the same USD base cost for a given size."""
    costs = {}
    for color in detail['colorVariants']:
        if not color['available']:
            continue
        for variant in color['sizeVariants']:
            if not variant['available']:
                continue
            size, price = variant['size'], variant['price']
            cents = Decimal(str(price['amount'])) * 100
            if price['currency'] != 'USD' or cents != int(cents) or cents < 0:
                raise ValueError(f"Unexpected price for {detail['productId']} {size}")
            if costs.setdefault(size, int(cents)) != cents:
                raise ValueError(f"Price varies by color for {detail['productId']} {size}")
    return costs


def compact(entry, detail):
    assert entry['productId'] == detail['productId']
    colors = []
    for variant in detail['colorVariants']:
        if not variant['available']:
            continue
        color = variant['color']
        sizes = [s['size'] for s in variant['sizeVariants'] if s['available']]
        if sizes:
            colors.append([color['name'], color['hex'], sizes])
    areas = []
    for area in detail['customizableAreas']:
        if not area['available']:
            continue
        d = area['dimensions']
        area_size = [d['pixelsWidth'], d['pixelsHeight'], d['dpi']] if d else None
        areas.append([area['type'], area['name'], area['productionMethod'] or detail['productionMethod'],
                      area_size, area['regionId'] if detail['supportsBackendRendering'] and area['supportsBackendRendering'] else None])
    record = dict(id=detail['productId'], name=detail['name'].strip(), brand=detail['brand'],
                description=description(detail.get('description')),
                category=detail['category'], slug=detail['slug'], method=detail['productionMethod'],
                thumbnail=entry['thumbnail'], photo=product_photo(detail), colors=colors, areas=areas)
    # The lead photo can depict a sold-out color. Preserve the matching
    # thumbnail pair for the picker, but never use it for another variant.
    if colors and record['photo']:
        lead = next(v for v in detail['colorVariants'] if v.get('photos'))
        if lead['color']['name'] != colors[0][0]:
            record['photoColor'] = lead['color']['name']
    if not any(area[4] for area in areas):
        url = 'https://products.fourthwall.com/' + quote(record['slug'], safe='')
        for suffix in ('?recommendProductionMethod=false', ''):
            with LOCK:
                time.sleep(.35)
            page = subprocess.run(['curl', '--retry', '2', '--max-time', '20', '--compressed',
                                   '-fsSL', url + suffix], stdout=subprocess.PIPE, text=True)
            if page.returncode == 0 and mark_designer(record, page.stdout):
                break
        else:
            raise ValueError('Could not identify the designer for ' + record['slug'])
    record['baseCosts'] = base_costs(detail)
    record['_photos'] = variant_photos(detail)
    return record


def variant_photos(detail):
    return {v['color']['name']: [p.get('url') for p in (v.get('photos') or [])]
            for v in detail['colorVariants'] if v['available']}


def write_photos(photos):
    scripts = Path(__file__).resolve().parent
    data = subprocess.check_output(['node', str(scripts / 'catalog-photos.mjs')],
                                   input=json.dumps(photos).encode())
    (scripts.parent / 'catalog-photos.mjs').write_bytes(data)


def write(records):
    # Keep the variant index out of the editor's initial download and the
    # server's catalog. The preview loads it on the first alternate view.
    photos = {record['id']: record.pop('_photos') for record in records}
    target = Path(__file__).resolve().parents[1] / 'catalog.mjs'
    with tempfile.NamedTemporaryFile('w', dir=target.parent, delete=False, encoding='utf8') as out:
        out.write('// Generated by scripts/build-catalog.py from the public Fourthwall catalog.\n')
        out.write('// baseCosts = Fourthwall base cost in USD cents by available size.\n')
        out.write('// Colors = [name, hex, available sizes]. Areas = [type, name, method, pixels and dpi, renderable region].\n')
        out.write('export default [\n')
        for record in records:
            out.write(json.dumps(record, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + ',\n')
        out.write('];\n')
    Path(out.name).replace(target)
    target.chmod(0o644)
    write_photos(photos)


if __name__ == '__main__':
    write(collect())

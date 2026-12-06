# Rebuild index.html from src/template.html and the coastline data.
import pathlib
s=pathlib.Path('src/template.html').read_text()
s=s.replace('__COAST__',pathlib.Path('src/coast.json').read_text()).replace('__WORLD__',pathlib.Path('src/world.json').read_text()).replace('__BATHY__',pathlib.Path('src/bathy.json').read_text())
pathlib.Path('index.html').write_text(s)

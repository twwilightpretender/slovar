"""Regenerate the Finder layout for a drag-to-Applications install (ds-store 1.3.2)."""
from pathlib import Path
from ds_store import DSStore

output = Path(__file__).with_name('finder.dsstore')
with DSStore.open(str(output), 'w+') as store:
    store['.']['vstl'] = ('type', b'icnv')
    store['.']['bwsp'] = dict(ShowPathbar=False, ShowSidebar=False, ShowStatusBar=False,
                              ShowTabView=False, ShowToolbar=False, WindowBounds='{{200, 200}, {540, 260}}')
    store['.']['icvp'] = dict(arrangeBy='none', backgroundType=0, gridSpacing=100.0,
                              iconSize=100.0, textSize=13.0, showIconPreview=True,
                              showItemInfo=False, labelOnBottom=True, viewOptionsVersion=1)
    store['Platinum Dict.app']['Iloc'] = (138, 116)
    store['Applications']['Iloc'] = (394, 116)

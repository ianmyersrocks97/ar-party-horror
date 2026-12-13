"""Apply the single Grok P2 copy finding and its two regression assertions."""
import pathlib

root = pathlib.Path(__file__).resolve().parents[4]
folder = root / 'gameplay-dev/minotaur-scene/sandbox/content/dressing'
client = folder / 'client.mjs'
tests = folder / 'dressing.browser.test.cjs'
before_client = client.read_bytes()
before_tests = tests.read_bytes()
old = b'Save will remain blocked until all placements validate.'
new = b'All placements are valid. You can save this dressing.'
assert before_client.count(old) == 1
after_tests = before_tests
for suffix in ('1', '1.'):
    old_wait = ("await p.waitForFunction(()=>document.querySelector('#dressingMessage').textContent.includes('Reviewed against room rev " + suffix + "'));").encode()
    new_wait = b"await p.waitForFunction(()=>{const text=document.querySelector('#dressingMessage').textContent;return text.includes('Reviewed against room rev 1. All placements are valid. You can save this dressing.')&&!text.includes('Save will remain blocked');});"
    assert after_tests.count(old_wait) == 1, suffix
    after_tests = after_tests.replace(old_wait, new_wait)
client.write_bytes(before_client.replace(old, new))
tests.write_bytes(after_tests)
print('Applied exactly one success sentence and two browser waits; no other files modified.')

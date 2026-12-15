"""Run the shared exact basket regressions in a real desktop browser."""
from pathlib import Path
import json

from playwright.sync_api import sync_playwright


def main():
    root = Path(__file__).resolve().parents[1]
    web = root / 'cartoptimizer/web'
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            page = browser.new_page()
            for name in ('package-size', 'offer-pricing', 'auto-planner', 'checkout',
                         'comparison', 'retail-types', 'basket-planner'):
                page.add_script_tag(path=str(web / (name + '.js')))
            page.add_script_tag(path=str(root / 'android/tests/global-minimum-speed.cjs'))
            timings = page.evaluate('() => globalThis.runOptimizationRegression()')
            print('Desktop Chromium: three exact-search benchmarks and 128 oracle comparisons passed')
            print(json.dumps(timings, indent=2))
        finally:
            browser.close()


if __name__ == '__main__':
    main()

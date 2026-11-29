import { Component } from '@angular/core';

/** The test-only Tool's illustration: a decorative 112×40 SVG, like a real Tool's. */
@Component({
  selector: 'wt-test-tool-illustration',
  templateUrl: './test-tool-illustration.html',
})
export class TestToolIllustration {}

/** The second test-only Tool's illustration, so a spec can tell the two cards apart. */
@Component({
  selector: 'wt-other-tool-illustration',
  templateUrl: './test-tool-illustration.html',
})
export class OtherToolIllustration {}

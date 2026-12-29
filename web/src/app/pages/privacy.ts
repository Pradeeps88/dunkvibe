import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="mx-auto max-w-2xl px-4 py-16 md:py-24">
      <p class="eyebrow">Privacy</p>
      <h1 class="mt-3 font-display text-5xl">Your camera stays yours</h1>
      <div class="mt-8 space-y-6 leading-relaxed text-neutral-700">
        <section><h2 class="text-sm font-bold uppercase tracking-[0.18em] text-neutral-900">Fitting room and fit scan</h2>
          <ul class="mt-3 list-disc space-y-2 pl-5">
            <li>The camera starts only when you press the button, after your browser asks your permission.</li>
            <li>Every frame is processed on your own device. Camera footage is never uploaded, stored or recorded, and never sent to analytics.</li>
            <li>A green “Camera on” indicator is shown the whole time the camera is running.</li>
            <li>The camera switches off when you close the fitting room, leave the page or switch to another tab.</li>
            <li>A picture you capture stays on your device unless you save or share it yourself.</li>
            <li>Fit-scan measurements are kept in your browser for 30 days so we can suggest sizes; you can clear them from the fit page at any time.</li>
          </ul></section>
        <section><h2 class="text-sm font-bold uppercase tracking-[0.18em] text-neutral-900">Shopping</h2>
          <p class="mt-3">Your account, addresses, bag and orders are stored on our servers so we can deliver your order. Payments are handled by our payment provider; we never see your full card number.</p></section>
        <section><h2 class="text-sm font-bold uppercase tracking-[0.18em] text-neutral-900">On this device</h2>
          <p class="mt-3">Your wishlist and the products you look at are remembered in this browser only, to show you things you might like. Nothing about them is sent to us.</p></section>
      </div>
    </article>`,
})
export default class Privacy {}

// The "Make an intro" referral form, shared by next-steps.html and client-dashboard.html.
// setupIntroForm(button, { source, name, email, ownRate }) opens it from that button.
window.setupIntroForm = function(opener, opts){
  var style = document.createElement('style');
  style.textContent = `
    /* Referral dialog */
    .ns-dialog{
      border:none;border-radius:var(--radius-lg);padding:0;
      width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 24px);
      box-shadow:0 20px 60px rgba(30,23,34,.35);color:var(--color-ink);
    }
    .ns-dialog::backdrop{background:rgba(30,23,34,.6);}
    .ns-dialog-inner{padding:28px 24px 24px;overflow-y:auto;max-height:calc(100dvh - 24px);}
    @media(min-width:600px){.ns-dialog-inner{padding:36px 36px 32px;}}
    .ns-close{
      position:absolute;top:8px;right:8px;width:44px;height:44px;
      background:transparent;border:none;font-size:30px;line-height:1;
      color:var(--color-lavender);cursor:pointer;border-radius:50%;
    }
    .ns-close:hover{background:var(--bg-light);}
    .ns-dialog h2{font-size:clamp(22px,4vw,28px);margin-bottom:8px;padding-right:36px;}
    .ns-dialog .ns-intro{color:var(--color-lavender);margin-bottom:22px;}
    .ns-form .form-group{margin-bottom:16px;}
    .ns-form label,.ns-form legend{display:block;font-weight:600;font-size:14px;margin-bottom:6px;}
    .ns-form .opt{font-weight:400;color:var(--color-lavender);}
    .ns-form input[type=text],.ns-form input[type=email]{
      width:100%;min-height:48px;padding:11px 14px;font:inherit;font-size:16px;
      border:1.5px solid #D3C6CF;border-radius:var(--radius-sm);background:#fff;color:var(--color-ink);
    }
    .ns-form input:focus{outline:none;border-color:var(--color-pink);}
    .ns-form fieldset{border:none;padding:0;margin:0 0 20px;}
    .ns-radio{display:flex;gap:10px;flex-wrap:wrap;}
    .ns-radio label{
      flex:1 1 140px;display:flex;align-items:center;gap:10px;margin:0;
      min-height:48px;padding:10px 14px;font-weight:600;cursor:pointer;
      border:1.5px solid #D3C6CF;border-radius:var(--radius-sm);
    }
    .ns-radio input{flex:none;width:20px;height:20px;accent-color:var(--color-pink);margin:0;}
    .ns-radio label:has(input:checked){border-color:var(--color-pink);background:var(--tint-pink);}
    .ns-form .btn{width:100%;min-height:50px;font-family:inherit;cursor:pointer;}
    .ns-form .btn[disabled]{opacity:.7;cursor:default;}
    .ns-error{display:none;margin-top:12px;color:#B3261E;font-weight:600;font-size:14px;}
    .ns-error.visible{display:block;}
    .ns-thanks{display:none;text-align:center;padding:12px 0 4px;}
    .ns-thanks.visible{display:block;}
    .ns-thanks h2{padding-right:0;}
    .ns-thanks p{color:var(--color-lavender);margin-bottom:22px;}
  `;
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend', `
  <dialog class="ns-dialog" id="intro-dialog" aria-labelledby="intro-title">
    <div class="ns-dialog-inner">
      <button class="ns-close" type="button" id="intro-close" aria-label="Close">&times;</button>

      <div id="intro-formwrap">
        <h2 id="intro-title">Make an intro</h2>
        <p class="ns-intro">Tell us who you have in mind. We'll take it from here.</p>
        <form class="ns-form" id="intro-form" novalidate>
          <div class="form-group">
            <label for="r-yname">Your name</label>
            <input type="text" id="r-yname" name="name" required autocomplete="name">
          </div>
          <div class="form-group">
            <label for="r-yemail">Your email</label>
            <input type="email" id="r-yemail" name="email" required autocomplete="email" inputmode="email">
          </div>
          <div class="form-group">
            <label for="r-tname">Their name</label>
            <input type="text" id="r-tname" name="their_name" required autocomplete="off">
          </div>
          <div class="form-group">
            <label for="r-temail">Their email</label>
            <input type="email" id="r-temail" name="their_email" required autocomplete="off" inputmode="email">
          </div>
          <div class="form-group">
            <label for="r-know">How you know them <span class="opt">(optional)</span></label>
            <input type="text" id="r-know" name="how_you_know" autocomplete="off">
          </div>
          <fieldset id="intro-reward">
            <legend>Reward preference</legend>
            <div class="ns-radio">
              <label><input type="radio" name="reward" value="$200 cash" required> $200 cash</label>
              <label><input type="radio" name="reward" value="Free build ($799 value)"> Free build ($799 value)</label>
            </div>
          </fieldset>
          <button type="submit" class="btn btn-primary" id="intro-submit">Send intro</button>
          <div class="ns-error" id="intro-error" role="alert"></div>
        </form>
      </div>

      <div class="ns-thanks" id="intro-thanks" role="status" aria-live="polite" tabindex="-1">
        <h2>Thank you!</h2>
        <p>We'll reach out to them warmly and keep you posted along the way.</p>
        <p>If you have a minute, a <a href="https://www.google.com/search?q=the+endurance+group#lrd=0x4cb286cf4bc79dbf:0x948f545f5876d15e,1,,,," target="_blank" rel="noopener noreferrer" style="color:var(--color-pink-dark);font-weight:700;text-decoration:underline;text-underline-offset:3px;">Google review</a> would mean a lot too.</p>
        <button class="btn btn-secondary" type="button" id="intro-done">Close</button>
      </div>
    </div>
  </dialog>
  `);

  var dlg = document.getElementById('intro-dialog');
  var form = document.getElementById('intro-form');
  var formWrap = document.getElementById('intro-formwrap');
  var thanks = document.getElementById('intro-thanks');
  var btn = document.getElementById('intro-submit');
  var err = document.getElementById('intro-error');
  var rewardField = document.getElementById('intro-reward');
  function prefill(){
    // People with their own agreed rate are not asked to choose the standard reward.
    rewardField.hidden = !!opts.ownRate;
    if (opts.name) form.elements.name.value = opts.name;
    if (opts.email) form.elements.email.value = opts.email;
  }

  function open(){
    formWrap.style.display = ''; thanks.classList.remove('visible'); err.classList.remove('visible');
    prefill();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open','');
  }
  function close(){ if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); opener.focus(); }
  opener.addEventListener('click', open);
  document.getElementById('intro-close').addEventListener('click', close);
  document.getElementById('intro-done').addEventListener('click', close);
  dlg.addEventListener('click', function(e){ if (e.target === dlg) close(); });

  function showErr(msg){ err.textContent = msg; err.classList.add('visible'); }

  form.addEventListener('submit', function(e){
    e.preventDefault();
    err.classList.remove('visible');
    var f = form.elements;
    var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!f.name.value.trim() || !f.their_name.value.trim()) return showErr('Please add both names.');
    if (!emailRe.test(f.email.value.trim()) || !emailRe.test(f.their_email.value.trim())) return showErr('Please check the email addresses.');
    if (!opts.ownRate && !form.querySelector('input[name="reward"]:checked')) return showErr('Please choose $200 cash or a free build.');

    var reward = opts.ownRate ? 'Their own agreed rate' : form.querySelector('input[name="reward"]:checked').value;
    var message = 'CLIENT REFERRAL (' + opts.source + ' page)\n\n' +
      'Referred by: ' + f.name.value.trim() + ' <' + f.email.value.trim() + '>\n' +
      'Introducing: ' + f.their_name.value.trim() + ' <' + f.their_email.value.trim() + '>\n' +
      'How they know them: ' + (f.how_you_know.value.trim() || 'Not provided') + '\n' +
      'Reward preference: ' + reward;
    var body = new URLSearchParams({
      name: f.name.value.trim(), email: f.email.value.trim(),
      company: 'Referral: ' + f.their_name.value.trim(),
      message: message, type: 'referral', source: opts.source
    }).toString();

    btn.disabled = true; btn.textContent = 'Sending...';
    fetch('/api/contact', {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body: body})
      .then(function(r){ return r.json(); })
      .then(function(d){
        if (!d.ok) throw new Error('fail');
        form.reset(); formWrap.style.display = 'none';
        thanks.classList.add('visible'); thanks.focus();
      })
      .catch(function(){ showErr('Something went wrong. Please try again, or just reply to any email from us.'); })
      .then(function(){ btn.disabled = false; btn.textContent = 'Send intro'; });
  });
};

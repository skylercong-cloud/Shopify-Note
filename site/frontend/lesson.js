const FrontendLesson = (() => {
  const markdown = new marked.Marked();
  let formulas = [];

  function formula(match, display) {
    return { type: display ? 'mathBlock' : 'mathInline', raw: match[0], tex: match[1] ?? match[2], display };
  }

  function placeholder(token) {
    return '<span data-course-formula="' + (formulas.push(token) - 1) + '"></span>';
  }

  markdown.use({
    renderer: { html: () => '' },
    extensions: [
      {
        name: 'mathBlock',
        level: 'block',
        tokenizer(source) {
          const match = /^(?:\$\$[ \t]*\n?([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?:\n|$)/.exec(source);
          if (match) return formula(match, true);
        },
        renderer: placeholder,
      },
      {
        name: 'mathInline',
        level: 'inline',
        start(source) {
          return source.search(/[$]|\\\(/);
        },
        tokenizer(source) {
          const match = /^(?:\$(?![$\s])((?:\\.|[^$\n\\])+?)\$|\\\((.+?)\\\))/.exec(source);
          if (match) return formula(match, false);
        },
        renderer: placeholder,
      },
    ],
  });

  function render(article, source, lesson) {
    formulas = [];
    const fragment = DOMPurify.sanitize(markdown.parse(source), {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: { html: true },
    });
    for (const element of fragment.querySelectorAll('img[src], a[href]')) {
      const attribute = element.tagName === 'IMG' ? 'src' : 'href';
      const reference = element.getAttribute(attribute);
      if (/^(?:\.\/)?assets\//.test(reference)) {
        const base = new URL(lesson.assetsBase, location.href);
        const url = new URL(reference, base);
        if (url.href.startsWith(base.href + 'assets/')) element.setAttribute(attribute, url.href);
        else element.removeAttribute(attribute);
      }
    }
    for (const element of fragment.querySelectorAll('[data-course-formula]')) {
      const token = formulas[Number(element.dataset.courseFormula)];
      if (!token) continue;
      if (window.katex) katex.render(token.tex.trim(), element, { displayMode: token.display, throwOnError: false });
      else element.textContent = token.raw;
    }
    article.replaceChildren(fragment);
  }

  async function addDemo(article, lesson) {
    const section = document.createElement('section');
    section.className = 'lesson-demo';
    const title = document.createElement('h2');
    title.textContent = '交互演示';
    const status = document.createElement('p');
    status.textContent = '正在加载演示…';
    section.append(title, status);
    article.append(section);
    try {
      const resource = new URL(lesson.demo, location.href);
      const response = await fetch(resource);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const { html } = await response.json();
      if (!section.isConnected) return;
      const demoBase = new URL('./', resource);
      const lessonBase = new URL('../', demoBase);
      const policy = [
        "default-src 'none'",
        'base-uri ' + demoBase,
        "script-src 'unsafe-inline' " + lessonBase,
        "style-src 'unsafe-inline' " + lessonBase,
        'img-src data: ' + lessonBase,
        'font-src data: ' + lessonBase,
        "form-action 'none'",
      ].join('; ');
      const frame = document.createElement('iframe');
      frame.title = lesson.title + ' · 交互演示';
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.referrerPolicy = 'no-referrer';
      frame.srcdoc = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy
        + '"><base href="' + demoBase.href + '">' + html;
      status.replaceWith(frame);
    } catch {
      status.textContent = '演示暂时无法加载。';
    }
  }

  return { render, addDemo };
})();

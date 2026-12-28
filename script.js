(function () {
    const reduceMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function isReducedMotion() {
        return !!(
            (reduceMotionQuery && reduceMotionQuery.matches) ||
            document.documentElement.classList.contains('reduce-motion')
        );
    }

    // ==========================================
    // 1. 滚动效果（导航栏状态 + 三角形滑入 + 线条生长变色）
    //    合并为单个 passive 滚动监听，用 rAF 节流
    // ==========================================
    const navbar = document.querySelector('.navbar');
    const triangleRight = document.querySelector('.bg-triangle-right');
    const triangleLeft = document.querySelector('.bg-triangle-left');
    const treeSvg = document.querySelector('.tree-svg');
    const treeLines = document.querySelectorAll('.tree-line');

    let scrollTicking = false;
    let lastTreeProgress = -1;

    function updateScrollEffects() {
        scrollTicking = false;

        if (navbar) {
            navbar.classList.toggle('is-scrolled', window.scrollY > 8);
        }

        if (triangleRight && triangleLeft) {
            const active = window.scrollY > 50;
            triangleRight.classList.toggle('active', active);
            triangleLeft.classList.toggle('active', active);
        }

        if (!treeSvg || treeLines.length === 0) return;

        const rect = treeSvg.getBoundingClientRect();
        const start = window.innerHeight - 50;
        const end = window.innerHeight - 800;

        let progress = (start - rect.top) / (start - end);
        if (progress < 0) progress = 0;
        if (progress > 1) progress = 1;

        // 进度没变就不重复写样式
        if (Math.abs(progress - lastTreeProgress) < 0.001) return;
        lastTreeProgress = progress;

        const totalLength = 2000;
        const lit = progress > 0.2;

        treeLines.forEach(function (line, index) {
            let lineProgress = progress;

            // index 1、2 的线条：总进度超过 0.4 后才开始
            if (index === 1 || index === 2) {
                lineProgress = (progress - 0.4) * 1.5;
            }

            if (lineProgress < 0) lineProgress = 0;
            if (lineProgress > 1) lineProgress = 1;

            line.style.strokeDashoffset = totalLength - (totalLength * lineProgress);
            line.style.stroke = lit ? '#0071e3' : 'rgba(0, 113, 227, 0.3)';
            line.style.filter = lit ? 'drop-shadow(0 0 6px rgba(0, 113, 227, 0.6))' : 'none';
        });
    }

    window.addEventListener('scroll', function () {
        if (scrollTicking) return;
        scrollTicking = true;
        requestAnimationFrame(updateScrollEffects);
    }, { passive: true });
    updateScrollEffects();

    // ==========================================
    // 2. 鼠标跟随光晕：transform 移动 + 缓动拖尾
    //    鼠标停下后自动停止 rAF，触屏设备由 CSS 隐藏
    // ==========================================
    const glow = document.querySelector('.mouse-glow');
    const finePointer = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)').matches : true;
    if (glow && finePointer) {
        const GLOW_RADIUS = 300;
        let targetX = 0;
        let targetY = 0;
        let currentX = 0;
        let currentY = 0;
        let started = false;
        let visible = false;
        let rafId = null;

        function glowTick() {
            rafId = null;
            currentX += (targetX - currentX) * 0.16;
            currentY += (targetY - currentY) * 0.16;
            glow.style.transform = 'translate3d(' + (currentX - GLOW_RADIUS).toFixed(1) + 'px,' + (currentY - GLOW_RADIUS).toFixed(1) + 'px,0)';

            if (Math.abs(targetX - currentX) > 0.3 || Math.abs(targetY - currentY) > 0.3) {
                rafId = requestAnimationFrame(glowTick);
            }
        }

        document.addEventListener('mousemove', function (e) {
            if (isReducedMotion()) return;
            targetX = e.clientX;
            targetY = e.clientY;
            if (!started) {
                currentX = targetX;
                currentY = targetY;
                started = true;
            }
            if (!visible) {
                visible = true;
                glow.style.opacity = '1';
            }
            if (rafId === null) rafId = requestAnimationFrame(glowTick);
        }, { passive: true });

        document.addEventListener('mouseleave', function () {
            visible = false;
            glow.style.opacity = '0';
        });
    }

    // ==========================================
    // 3. 首页滚动入场（标题 → 故事区依次淡入上浮）
    // 4. 卡片 3D 倾斜（小角度 + 平滑跟随 + 跟随高光）
    // ==========================================
    function initEntranceAndTilt() {
        if (isReducedMotion()) return;

        const heroItems = Array.prototype.slice.call(document.querySelectorAll('.hero-fullscreen > *'));
        heroItems.forEach(function (el, index) {
            el.classList.add('reveal');
            el.style.setProperty('--reveal-delay', (80 + index * 90) + 'ms');
        });
        if (heroItems.length) {
            requestAnimationFrame(function () {
                requestAnimationFrame(function () {
                    heroItems.forEach(function (el) { el.classList.add('is-visible'); });
                });
            });
        }

        const scrollReveals = Array.prototype.slice.call(
            document.querySelectorAll('.about-section .about-title, .about-section .card-wrapper, .about-section .btn-container')
        );
        scrollReveals.forEach(function (el, index) {
            el.classList.add('reveal');
            el.style.setProperty('--reveal-delay', (index * 90) + 'ms');
        });
        if (scrollReveals.length && 'IntersectionObserver' in window) {
            const observer = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-visible');
                        observer.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
            scrollReveals.forEach(function (el) { observer.observe(el); });
        } else {
            scrollReveals.forEach(function (el) { el.classList.add('is-visible'); });
        }

        document.querySelectorAll('.card-wrapper').forEach(function (wrapper) {
            const card = wrapper.querySelector('.story-card');
            if (!card) return;

            let targetX = 0;
            let targetY = 0;
            let currentX = 0;
            let currentY = 0;
            let hover = 0;
            let targetHover = 0;
            let rafId = null;

            function tiltTick() {
                rafId = null;
                currentX += (targetX - currentX) * 0.16;
                currentY += (targetY - currentY) * 0.16;
                hover += (targetHover - hover) * 0.18;

                const settled =
                    Math.abs(targetX - currentX) < 0.02 &&
                    Math.abs(targetY - currentY) < 0.02 &&
                    Math.abs(targetHover - hover) < 0.002;

                if (settled) {
                    currentX = targetX;
                    currentY = targetY;
                    hover = targetHover;
                }

                card.style.transform =
                    'translateY(' + (-6 * hover).toFixed(2) + 'px) ' +
                    'rotateX(' + currentX.toFixed(2) + 'deg) ' +
                    'rotateY(' + currentY.toFixed(2) + 'deg) ' +
                    'scale(' + (1 + 0.025 * hover).toFixed(4) + ')';

                if (!settled) {
                    rafId = requestAnimationFrame(tiltTick);
                }
            }

            function startTilt() {
                if (rafId === null) rafId = requestAnimationFrame(tiltTick);
            }

            wrapper.addEventListener('mouseenter', function () {
                targetHover = 1;
                card.classList.add('is-tilting');
                startTilt();
            });

            wrapper.addEventListener('mousemove', function (e) {
                const rect = wrapper.getBoundingClientRect();
                const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
                const MAX = 7; // 最大倾斜角度（原来是 20°，这里收到 ±7°）
                targetY = (px - 0.5) * 2 * MAX;
                targetX = (0.5 - py) * 2 * MAX;
                card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
                card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
                startTilt();
            }, { passive: true });

            wrapper.addEventListener('mouseleave', function () {
                targetHover = 0;
                targetX = 0;
                targetY = 0;
                card.classList.remove('is-tilting');
                startTilt();
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initEntranceAndTilt);
    } else {
        initEntranceAndTilt();
    }
})();

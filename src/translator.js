import { buildPrompt, matchTerms } from './prompt.js';
import { API_CONFIG, languageMap, translationCache, MAX_CACHE_SIZE, getProxyURL, hasProxyURL } from './config.js';
import { getLanguageLabel } from './languages.js';
import { removeQuotes } from './utils.js';
import { buildStyleInstruction, multiWitnessRule, normalizeStyle } from './style.js';
import {
    canUseMitra,
    focusForField,
    isMitraReachable,
    targetLabelFor,
    translateWithMitra,
    witnessFieldFor
} from './mitra.js';
import { buildLexiconContext, getLoadedLexicon, loadLexicon } from './lexicon.js';

export const ENGINES = {
    MITRA: 'mitra',
    DEEPSEEK: 'deepseek',
    BUILTIN: 'builtin'
};

export const ENGINE_LABELS = {
    [ENGINES.MITRA]: 'MITRA 佛典专用引擎',
    [ENGINES.DEEPSEEK]: 'DeepSeek 通用模型',
    [ENGINES.BUILTIN]: '内置术语模式'
};

// 加载术语数据库
let buddhistTerms = {};

export async function loadTerms() {
    try {
        const response = await fetch('./src/terms.json');
        const data = await response.json();
        // 将分类术语展平为一级对象
        buddhistTerms = {};
        for (const category of Object.values(data)) {
            Object.assign(buddhistTerms, category);
        }
    } catch (error) {
        console.error('术语库加载失败:', error);
    }
}

export function findMatchingTerms(text) {
    return matchTerms(text, buddhistTerms);
}

// 缓存相关
function getCacheKey(text, sourceLang, targetLang, variant = '') {
    return JSON.stringify([sourceLang, targetLang, variant, text.trim()]);
}

function cleanCache() {
    if (translationCache.size >= MAX_CACHE_SIZE) {
        const firstKey = translationCache.keys().next().value;
        translationCache.delete(firstKey);
    }
}

/** 译风与引擎不同，译文就该不同，所以它们必须进缓存键。 */
function variantKey(engine, style) {
    const normalized = normalizeStyle(style);
    return [
        engine,
        normalized.category,
        normalized.literalness,
        normalized.termRendering,
        normalized.register,
        normalized.depth
    ].join('/');
}

// 构建翻译 prompt
export function createTranslationPrompt(text, sourceLang, targetLang, options = {}) {
    return buildPrompt(text, sourceLang, targetLang, options, buddhistTerms);
}

export function buildProxyPayload(text, sourceLang, targetLang, options = {}) {
    const payload = { text, sourceLang, targetLang };
    if (options.style) payload.style = normalizeStyle(options.style);
    if (options.focusLang) payload.focusLang = options.focusLang;
    if (options.lexiconContext) payload.useLexicon = true;
    return payload;
}

function buildProxyTranslateURL(proxyURL) {
    return `${proxyURL}/translate`;
}

export class IncompleteTranslation extends Error {
    constructor(text) {
        super('译文未完成：已达到输出上限，请缩短原文重试。');
        this.text = text;
    }
}

export function describeTranslationError(error) {
    const message = error?.message || String(error || '');

    if (/API密钥未配置|服务端 API 密钥未配置/.test(message)) {
        return '请先配置 DeepSeek API 密钥，或启用 Worker 代理。';
    }
    if (/MITRA 请求超时/.test(message)) {
        return 'MITRA 引擎响应超时，请稍后重试或改用 DeepSeek。';
    }
    if (/MITRA 请求失败:\s*(?:429|5\d\d)\b/.test(message)) {
        return 'MITRA 引擎暂时不可用，请稍后重试或改用 DeepSeek。';
    }
    if (/MITRA/.test(message)) {
        return 'MITRA 引擎调用失败，请稍后重试或改用 DeepSeek。';
    }
    if (/API请求失败:\s*(?:401|403)\b/.test(message)) {
        return 'DeepSeek API 密钥无效，请检查后重新保存。';
    }
    if (/API请求失败:\s*429\b/.test(message)) {
        return 'DeepSeek 请求过于频繁或额度不足，请稍后重试。';
    }
    if (/超时/.test(message)) {
        return '翻译请求超时，请稍后重试。';
    }
    if (/network|failed to fetch/i.test(message)) {
        return '网络连接失败，请检查网络或 Worker 代理配置。';
    }
    if (/API请求失败:\s*5\d\d\b|DeepSeek API 错误:\s*5\d\d\b|代理请求失败/.test(message)) {
        return 'DeepSeek 服务暂时不可用，请稍后重试。';
    }

    return 'AI 翻译暂时不可用，已使用内置模式。';
}

// DeepSeek API 翻译（支持直连和代理模式）
export async function translateWithDeepSeek(text, sourceLang, targetLang, options = {}) {
    const proxyURL = getProxyURL();
    const apiKey = typeof API_CONFIG.apiKey === 'string' ? API_CONFIG.apiKey.trim() : '';

    /*
     * 用户自己填的密钥优先于中转。
     *
     * 这条曾经坏过：站点把 proxyURL 写死进 config.js 之后（#79），hasProxyURL()
     * 恒为 true，于是无条件走中转——而那个中转只为 MITRA 而设、没有配
     * DEEPSEEK_API_KEY，结果是「服务端 API 密钥未配置」，**用户明明填了自己的
     * 密钥却从未被使用**。本项目是开源自部署的，BYOK 是 DeepSeek 那条路唯一
     * 现实的用法，不能被公共中转挡住。
     */
    const useProxy = hasProxyURL() && !apiKey;

    // 检查缓存
    const cacheKey = getCacheKey(text, sourceLang, targetLang, options.cacheVariant || '');
    if (translationCache.has(cacheKey)) {
        return translationCache.get(cacheKey);
    }

    if (!useProxy && !apiKey) {
        throw new Error('API密钥未配置');
    }

    const prompt = createTranslationPrompt(text, sourceLang, targetLang, options);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
        let response;

        if (useProxy) {
            // 代理模式：密钥存在服务端，前端只发翻译请求
            response = await fetch(buildProxyTranslateURL(proxyURL), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildProxyPayload(text, sourceLang, targetLang, options)),
                signal: controller.signal
            });
        } else {
            // 直连模式：密钥在前端 localStorage
            response = await fetch(API_CONFIG.baseURL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: 'deepseek-chat',
                    messages: [
                        { role: 'system', content: '你是佛教文献翻译专家，提供准确、简洁的翻译。' },
                        { role: 'user', content: prompt }
                    ],
                    temperature: 0.1,
                    max_tokens: 800,
                    top_p: 0.9,
                    stream: false
                }),
                signal: controller.signal
            });
        }

        clearTimeout(timeoutId);

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(`API请求失败: ${response.status} ${(typeof errorData.error === 'string' ? errorData.error : errorData.error?.message) || response.statusText}`);
        }

        const data = await response.json().catch(() => {
            throw new Error('API返回数据格式错误');
        });

        let result;
        if (useProxy) {
            // 代理返回格式: { translation: "..." }
            if (typeof data.translation !== 'string' || data.translation.trim().length === 0) {
                throw new Error('API返回数据格式错误');
            }
            result = data.translation.trim();
        } else {
            const content = data.choices?.[0]?.message?.content;
            if (typeof content !== 'string' || content.trim().length === 0) {
                throw new Error('API返回数据格式错误');
            }
            result = content.trim();
        }

        result = removeQuotes(result);
        if (typeof result !== 'string' || result.trim().length === 0) {
            throw new Error('API返回数据格式错误');
        }

        if ((useProxy ? data.finish_reason : data.choices[0].finish_reason) === 'length') {
            throw new IncompleteTranslation(result);
        }

        // 缓存结果
        cleanCache();
        translationCache.set(cacheKey, result);

        return result;
    } catch (error) {
        clearTimeout(timeoutId);
        if (error.name === 'AbortError') {
            throw new Error('翻译请求超时，请稍后重试');
        }
        throw error;
    }
}

// 内置降级翻译
export function translateWithBuiltIn(text, sourceLang, targetLang) {
    // 检查佛教术语
    const matchedTerms = findMatchingTerms(text);
    if (matchedTerms.length > 0) {
        if (matchedTerms.length === 1 && text.trim() === matchedTerms[0].term) {
            if (targetLang === 'en') {
                return removeQuotes(matchedTerms[0].translation.split(' / ')[0] || matchedTerms[0].translation);
            } else if (targetLang === 'sa') {
                return removeQuotes(matchedTerms[0].translation.split(' / ')[1] || matchedTerms[0].translation);
            }
        }

        const glossary = matchedTerms.map(({ term, translation }) => `- ${term}: ${translation}`).join('\n');
        if (targetLang === 'zh') {
            return `术语参考：\n${glossary}\n\n内置模式仅提供术语参考；建议使用AI翻译获得完整段落译文。`;
        }
        return `Glossary guidance:\n${glossary}\n\nBuilt-in mode provides glossary guidance only; please use AI translation for a full passage translation.`;
    }

    if (sourceLang === 'zh-classical' && targetLang === 'zh') {
        return `${text}（现代中文解释：这是一段古典佛教文献，建议使用AI翻译获得更准确的现代中文解释）`;
    } else if (targetLang === 'zh') {
        return `${text}（建议使用AI翻译获得更准确的翻译结果）`;
    } else if (targetLang === 'en') {
        return `${text} (Please use AI translation for more accurate results)`;
    }
    return `翻译暂不支持此语言对：${languageMap[sourceLang]} → ${languageMap[targetLang]}`;
}

// 检查是否有缓存命中
export function hasCachedTranslation(text, sourceLang, targetLang, variant = '') {
    return translationCache.has(getCacheKey(text, sourceLang, targetLang, variant));
}

// --- 引擎调度 --------------------------------------------------------------

export function hasDeepSeekCredentials() {
    const apiKey = typeof API_CONFIG.apiKey === 'string' ? API_CONFIG.apiKey.trim() : '';
    return apiKey.length > 0;
}

/**
 * 决定这次翻译走哪个引擎。
 *
 * 默认优先 MITRA：它专治佛典、不要密钥。
 * 两种情况退回 DeepSeek：语种对 MITRA 接不了（译成文言文、从英文译出），
 * 或者这套部署还没配 Worker 中转（浏览器直连 dharmamitra 会被 CORS 挡下，
 * 详见 src/mitra.js 里 allowDirect 的注释）。
 */
export function selectEngine({ sourceLang, targetLang, text, preference = 'auto' }) {
    const mitraOk = canUseMitra(sourceLang, targetLang, text) && isMitraReachable();

    if (preference === ENGINES.MITRA) {
        return mitraOk ? ENGINES.MITRA : ENGINES.DEEPSEEK;
    }
    if (preference === ENGINES.DEEPSEEK) {
        return ENGINES.DEEPSEEK;
    }
    if (mitraOk) return ENGINES.MITRA;
    return ENGINES.DEEPSEEK;
}

/** 语种对本身 MITRA 能接，只是这套部署还没配中转 —— 界面要能把这两种情况说清楚。 */
export function mitraBlockedByDeployment({ sourceLang, targetLang, text }) {
    return canUseMitra(sourceLang, targetLang, text) && !isMitraReachable();
}

/** 把界面上的写本集合（应用语种代码）转成 cat-translate 的字段。 */
export function toMitraWitnesses(witnesses, fallbackText = '') {
    const mapped = {};
    for (const [lang, value] of Object.entries(witnesses || {})) {
        if (typeof value !== 'string' || !value.trim()) continue;
        const field = witnessFieldFor(lang, value) || witnessFieldFor('auto', value);
        if (!field) continue;
        // 同一路写本给了两段，就接在一起，不互相覆盖。
        mapped[field] = mapped[field] ? `${mapped[field]}\n${value.trim()}` : value.trim();
    }
    if (Object.keys(mapped).length === 0 && fallbackText.trim()) {
        const field = witnessFieldFor('auto', fallbackText);
        if (field) mapped[field] = fallbackText.trim();
    }
    return mapped;
}

/** 多路写本时给 DeepSeek 用的合并原文。 */
export function joinWitnessesForPrompt(witnesses) {
    const entries = Object.entries(witnesses || {})
        .filter(([, value]) => typeof value === 'string' && value.trim());
    if (entries.length <= 1) {
        return entries.length === 1 ? entries[0][1].trim() : '';
    }
    return entries
        .map(([lang, value]) => `【${getLanguageLabel(lang)}】\n${value.trim()}`)
        .join('\n\n');
}

/**
 * 统一入口：按需取术语索引、编译译风、选引擎、发请求。
 *
 * @returns {Promise<{ text: string, engine: string, fromCache: boolean, lexiconTerms: number }>}
 */
export async function translateText(request) {
    const {
        witnesses = {},
        sourceLang = 'auto',
        targetLang = 'zh',
        style,
        focusLang = '',
        preference = 'auto',
        /*
         * 默认**不注入**术语库。2026-08-17 起。
         *
         * 两轮盲评（共 55 段、6 与 12 位互不通气的判官、对照题守着）都测不出正收益：
         *   · 改前 vs 改后（15 段）        改后 2 : 4 改前，p = 0.688
         *   · 术语库 ON vs OFF（40 段）    ON 9 : 12 OFF，p = 0.664
         * 而且第二轮的语料是 select-passages.mjs 专为「让术语库的作用显现」挑的
         * ——术语库密集命中且命中词给出 ≥3 个不同梵文对应。**主场没赢。**
         *
         * 唯一失衡的败因是梵文括注注错（ON 30 次 : OFF 6 次；按条目 5:1，p = 0.219）。
         * 根因查到了：术语库按语料频次排序，而频次不跟正确性走，这里把排第一的递给模型：
         *   薩婆若 首选 sarva-ākāra-jña（一切種智），正确的 sarvajña 排第 4
         *   所知障 首选 jñā-āvaraṇa，正确的 jñeya-āvaraṇa 不在表里
         *   有漏   首选 āsrava（漏），正确的 sa āsrava 排第 2
         * 早先量的 87.5% 精确率量的是「这是不是一个真词条」，不是「首选形式对不对」。
         *
         * 数据与代码都留着——8,610 条挖掘结果本身是资产，只是在翻译链路上没有它的位置。
         * 传 useLexicon: true 就能开回来（eval/ 下的脚本正是这么用的）。
         * ⚠️ 要改回默认开，先跑一轮 eval/lexicon-onoff.mjs 拿出数字，别凭感觉。
         *
         * 完整记录见 eval/RESULTS.md「决定性实验」一节。
         */
        useLexicon = false
    } = request || {};

    const combined = joinWitnessesForPrompt(witnesses);
    if (!combined) {
        throw new Error('至少需要一段原文');
    }

    let lexiconContext = '';
    let lexiconTerms = 0;
    if (useLexicon) {
        try {
            const lexicon = getLoadedLexicon() || await loadLexicon();
            lexiconContext = buildLexiconContext(combined, lexicon);
            lexiconTerms = lexiconContext ? lexiconContext.split('\n').length - 1 : 0;
        } catch (error) {
            // 术语索引是锦上添花，加载不了不该挡住翻译
            console.warn('术语索引不可用:', error.message);
        }
    }

    const primaryText = witnesses[sourceLang] || Object.values(witnesses)[0] || combined;
    const engine = selectEngine({ sourceLang, targetLang, text: primaryText, preference });
    if (engine === ENGINES.MITRA) {
        const mitraWitnesses = toMitraWitnesses(witnesses, combined);
        const focusField = focusLang ? witnessFieldFor(focusLang, witnesses[focusLang] || '') : null;
        // 合参必须声明底本：A/B 实测显示裸用会让模型从次要写本倒推梵文、
        // 并把只在次要写本里的内容一并译进去（见 docs/competitive-baseline.md）。
        const witnessCount = Object.values(mitraWitnesses).filter(v => v && v.trim()).length;
        const extraRule = multiWitnessRule(witnessCount);

        /*
         * 多写本时**不能**默认 focus='equal'。
         *
         * 2026-08-16 三臂实测（eval/witness-ab.mjs）：自动取回的平行段来自 fojin
         * 的 chunk 切分，一个 chunk 约 333 字，而用户粘的往往只有百来字——
         * 收敛后仍有 15~50 条，覆盖范围远超那一段。focus='equal' 让模型等量对待，
         * 结果**译出了别的段落**：用户贴「三千大千世界中諸惡魔皆愁毒」，
         * 译文却是「Māra the Wicked One is pierced by the thorn of grief」。
         * 那比没有这个功能更糟。
         *
         * 所以用户没指定侧重时，以他真正粘进主输入框的那一路为底本——
         * 这也才与 multiWitnessRule 里「以主写本为准」的措辞一致。
         */
        const primaryField = witnessFieldFor(sourceLang, primaryText) || witnessFieldFor('auto', primaryText);
        const effectiveFocus = focusField && mitraWitnesses[focusField]
            ? focusForField(focusField)
            : (witnessCount > 1 && primaryField ? focusForField(primaryField) : 'equal');

        const params = {
            witnesses: mitraWitnesses,
            targetLabel: targetLabelFor(targetLang),
            focus: effectiveFocus,
            context: lexiconContext,
            styleInstruction: [buildStyleInstruction(style), extraRule].filter(Boolean).join(' ')
        };
        const cacheKey = JSON.stringify([engine, params]);
        if (translationCache.has(cacheKey)) {
            return { text: translationCache.get(cacheKey), engine, fromCache: true, lexiconTerms, focus: effectiveFocus };
        }
        const text = await translateWithMitra(params);
        cleanCache();
        translationCache.set(cacheKey, text);
        return { text, engine, fromCache: false, lexiconTerms, focus: effectiveFocus };
    }

    const multiple = Object.keys(witnesses).length > 1;
    const primaryLang = focusLang && witnesses[focusLang] ? focusLang : sourceLang;
    const focus = multiple ? primaryLang : '';
    const cacheVariant = JSON.stringify([style ? variantKey(engine, style) : engine, focus, lexiconContext]);
    const options = { style, lexiconContext, focusLang: focus, cacheVariant };
    const parts = multiple || lexiconContext ? [combined] : splitPassage(combined);
    const fromCache = parts.every(part => hasCachedTranslation(part, sourceLang, targetLang, cacheVariant));
    const translations = [];
    for (const part of parts) {
        try {
            translations.push(await translateWithDeepSeek(part, sourceLang, targetLang, options));
        } catch (error) {
            if (!(error instanceof IncompleteTranslation)) throw error;
            translations.push(error.text);
            return { text: translations.join('\n\n'), engine, fromCache: false, lexiconTerms, focus, incomplete: true };
        }
    }
    return { text: translations.join('\n\n'), engine, fromCache, lexiconTerms, focus };
}

// Keep short passages and parallel witnesses together. Split long single witnesses
// only at supplied line boundaries, preserving their order and verse lines.
function splitPassage(text) {
    const parts = [];
    let part = '';
    for (const line of text.split('\n')) {
        if (part && part.length + line.length > 700) {
            parts.push(part.trim());
            part = '';
        }
        part += (part ? '\n' : '') + line;
    }
    if (part.trim()) parts.push(part.trim());
    return parts.filter(Boolean);
}

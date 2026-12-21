/**
 * 应用更新工具模块
 * 封装版本检测、忽略版本、更新弹窗、浏览器跳转等逻辑
 * 详见：docs/specs/update-flow-design.md
 */

import { API_BASE } from '@/config/base'

// 本地存储key
const STORAGE_KEY_IGNORED = 'wbtools_ignored_versions'
const STORAGE_KEY_PROMPT = 'wbtools_update_prompt_state'

// 连续取消达到该天数后自动忽略该版本
const CANCEL_IGNORE_DAYS = 3

// 待展示的更新信息与全局弹窗回调（由 update-dialog.vue 注册，多页面各有一份）
let pendingVersionInfo = null
const dialogHandlers = new Set()

/**
 * 获取本地版本信息
 * @returns {Object} { versionCode: number, versionName: string }
 */
function getLocalVersion() {
  let versionCode = 0
  let versionName = '1.0.0'

  // #ifdef APP-PLUS
  try {
    if (typeof plus !== 'undefined' && plus.runtime) {
      versionCode = parseInt(plus.runtime.versionCode, 10) || 0
      versionName = plus.runtime.version || versionName
    }
  } catch (e) {
    console.warn('[Update] 获取本地版本号失败:', e)
  }
  // #endif

  return { versionCode, versionName }
}

/**
 * 获取被忽略的版本列表
 * @returns {number[]}
 */
function getIgnoredVersions() {
  try {
    const ignored = uni.getStorageSync(STORAGE_KEY_IGNORED)
    return ignored ? JSON.parse(ignored) : []
  } catch (e) {
    return []
  }
}

/**
 * 忽略指定版本，仅对该版本号生效
 * @param {number} versionCode
 */
export function ignoreCurrentVersion(versionCode) {
  const ignored = getIgnoredVersions()
  if (!ignored.includes(versionCode)) {
    ignored.push(versionCode)
    uni.setStorageSync(STORAGE_KEY_IGNORED, JSON.stringify(ignored))
  }
}

function formatYMD(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function todayStr() {
  return formatYMD(new Date())
}

/**
 * 更新提示状态：{ versionCode, lastPromptDate, cancelCount, lastCancelDate }
 */
function getPromptState() {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY_PROMPT)
    return raw ? JSON.parse(raw) : null
  } catch (e) {
    return null
  }
}

function setPromptState(state) {
  uni.setStorageSync(STORAGE_KEY_PROMPT, JSON.stringify(state))
}

function clearPromptState() {
  uni.removeStorageSync(STORAGE_KEY_PROMPT)
}

/**
 * 用户点「取消」：累计“连续取消天数”，连续 3 日取消则忽略该版本
 * @param {number} versionCode
 * @returns {boolean} 是否因本次取消而忽略了该版本
 */
export function handleUpdateCancel(versionCode) {
  const today = todayStr()
  const prev = getPromptState()
  const state = prev && prev.versionCode === versionCode
    ? prev
    : { versionCode, lastPromptDate: today, cancelCount: 0, lastCancelDate: '' }

  // 同一天重复取消不重复累加
  if (state.lastCancelDate !== today) {
    const yesterday = formatYMD(new Date(Date.now() - 24 * 60 * 60 * 1000))
    state.cancelCount = state.lastCancelDate === yesterday ? (state.cancelCount || 0) + 1 : 1
    state.lastCancelDate = today
  }

  if (state.cancelCount >= CANCEL_IGNORE_DAYS) {
    ignoreCurrentVersion(versionCode)
    clearPromptState()
    return true
  }
  setPromptState(state)
  return false
}

/**
 * 用户点了「去下载」：重置连续取消计数
 * @param {number} versionCode
 */
export function handleUpdateDownload(versionCode) {
  const state = getPromptState()
  if (state && state.versionCode === versionCode && state.cancelCount) {
    state.cancelCount = 0
    state.lastCancelDate = ''
    setPromptState(state)
  }
}

/**
 * 清理已安装版本及更早的忽略记录，避免忽略列表无限增长
 * @param {number} localVersionCode
 */
function pruneIgnoredVersions(localVersionCode) {
  const ignored = getIgnoredVersions()
  const kept = ignored.filter((code) => code > localVersionCode)
  if (kept.length !== ignored.length) {
    uni.setStorageSync(STORAGE_KEY_IGNORED, JSON.stringify(kept))
  }
}

/**
 * 从服务器获取最新版本信息
 * @returns {Promise<Object|null>}
 */
function fetchLatestVersion() {
  return new Promise((resolve, reject) => {
    // H5 通过 Vite proxy 转发避免跨域问题
    // #ifdef H5
    const url = '/api/wbtools_version/latest'
    // #endif
    // #ifndef H5
    const url = `${API_BASE}/api/wbtools_version/latest`
    // #endif

    uni.request({
      url: url,
      method: 'GET',
      success: (res) => {
        if (res.statusCode === 200 && res.data && res.data.versionCode) {
          resolve(res.data)
        } else if (res.statusCode === 404) {
          resolve(null)
        } else {
          reject(new Error('服务器返回异常'))
        }
      },
      fail: (err) => {
        reject(err)
      }
    })
  })
}

/**
 * 打开浏览器下载链接
 * @param {string} url
 */
export function openDownloadUrl(url) {
  if (!url) {
    uni.showToast({ title: '下载地址未配置', icon: 'none', duration: 2000 })
    return
  }
  // #ifdef H5
  window.open(url, '_blank')
  // #endif

  // #ifdef APP-PLUS
  if (typeof plus !== 'undefined' && plus.runtime) {
    plus.runtime.openURL(url)
  } else {
    uni.setClipboardData({
      data: url,
      success: () => {
        uni.showToast({
          title: '下载链接已复制，请在浏览器中打开',
          icon: 'none',
          duration: 3000
        })
      }
    })
  }
  // #endif

  // #ifdef MP
  uni.setClipboardData({
    data: url,
    success: () => {
      uni.showToast({
        title: '下载链接已复制，请在浏览器中打开',
        icon: 'none',
        duration: 3000
      })
    }
  })
  // #endif
}

/**
 * 注册更新弹窗回调（由 update-dialog.vue 调用）
 * 若检测逻辑先于弹窗组件完成，会先暂存，注册时立即补触发
 * @param {(versionInfo: Object) => void} handler
 */
export function onUpdateDialog(handler) {
  dialogHandlers.add(handler)
  if (pendingVersionInfo) {
    const info = pendingVersionInfo
    pendingVersionInfo = null
    dialogHandlers.forEach((h) => h(info))
  }
}

/**
 * 检查更新
 * @param {Object} [options]
 * @param {boolean} [options.silent=false] - 静默模式，已是最新时不做提示
 * @param {boolean} [options.manual=false] - 手动检查：绕过“每日首次”和忽略版本限制
 * @returns {Promise<void>}
 */
export async function checkUpdate(options = {}) {
  const { silent = false, manual = false } = options

  try {
    const localInfo = getLocalVersion()
    const remoteInfo = await fetchLatestVersion()

    if (!remoteInfo) {
      if (!silent) {
        uni.showToast({
          title: '暂无版本信息',
          icon: 'none',
          duration: 2000
        })
      }
      return
    }

    // 比较版本号：线上不高于本地视为已是最新
    if (remoteInfo.versionCode <= localInfo.versionCode) {
      if (!silent) {
        uni.showToast({
          title: '已是最新版本',
          icon: 'success',
          duration: 2000
        })
      }
      return
    }

    // 清理已安装版本及更早的忽略记录
    pruneIgnoredVersions(localInfo.versionCode)

    // 忽略列表与“每日首次提示”仅对非强制更新生效，强制更新每次都弹
    if (!remoteInfo.forceUpdate && !manual) {
      const ignoredVersions = getIgnoredVersions()
      if (ignoredVersions.includes(remoteInfo.versionCode)) {
        console.log('[Update] 该版本已被忽略，跳过更新提示')
        return
      }
      const today = todayStr()
      const state = getPromptState()
      const sameVersion = state && state.versionCode === remoteInfo.versionCode
      if (sameVersion && state.lastPromptDate === today) {
        console.log('[Update] 今日已提示过，跳过更新提示')
        return
      }
      setPromptState({
        versionCode: remoteInfo.versionCode,
        lastPromptDate: today,
        cancelCount: sameVersion ? (state.cancelCount || 0) : 0,
        lastCancelDate: sameVersion ? (state.lastCancelDate || '') : ''
      })
    }

    if (dialogHandlers.size > 0) {
      dialogHandlers.forEach((h) => h(remoteInfo))
    } else {
      // 弹窗组件尚未挂载，先暂存，等注册后补触发
      pendingVersionInfo = remoteInfo
    }
  } catch (error) {
    console.error('[Update] 检查更新失败:', error)
    if (!silent) {
      uni.showToast({
        title: '检查更新失败',
        icon: 'none',
        duration: 2000
      })
    }
  }
}

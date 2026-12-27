// FX Studio Pro - OpenFX transition plugins (for EDIUS via its OFX bridge, or any OFX host).
#include <cmath>
#include <cstring>
#include <cstdlib>
#include <algorithm>
#include <new>
#include "ofxImageEffect.h"
#ifdef _WIN32
#define EXPORT extern "C" __declspec(dllexport)
#else
#define EXPORT extern "C" __attribute__((visibility("default")))
#endif

static OfxHost* gHost;
static const OfxPropertySuiteV1* gProp;
static const OfxImageEffectSuiteV1* gFx;
static const OfxParameterSuiteV1* gParam;

enum Kind { DISSOLVE, WHITE_FLASH, BLACK_DIP, GOLD_FLASH, GLOW, SOFT_BLUR, ZOOM_IN, ZOOM_OUT, SPIN, WIPE_LEFT, WIPE_RIGHT, WIPE_UP, WIPE_DOWN,
  CIRCLE, DIAMOND, CLOCK, BLINDS, CHECKER, PIXELS, LIGHT_LEAK, SLICE_GLITCH, RGB_SPLIT, KIND_COUNT };
static const char* NAMES[KIND_COUNT] = { "Cross Dissolve", "White Flash", "Black Dip", "Gold Flash", "Warm Glow", "Soft Blur", "Zoom In", "Zoom Out", "Spin",
  "Wipe Left", "Wipe Right", "Wipe Up", "Wipe Down", "Circle Open", "Diamond Open", "Clock Wipe", "Venetian Blinds", "Checkerboard", "Pixel Dissolve",
  "Light Leak", "Slice Glitch", "RGB Split" };

struct Px { float r, g, b, a; };
static float clamp01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
static float rnd(int i) { double x = std::sin(i * 127.1 + 311.7) * 43758.5453; return float(x - std::floor(x)); }
static Px mix(Px a, Px b, float t) { return { a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, a.a + (b.a - a.a) * t }; }

struct Image {
  OfxPropertySetHandle h = nullptr;
  char* data = nullptr;
  OfxRectI b = { 0, 0, 0, 0 };
  int rowBytes = 0, comps = 4, bytes = 1;
  bool load(OfxPropertySetHandle img) {
    h = img;
    void* p = nullptr; char* depth = nullptr; char* comp = nullptr;
    gProp->propGetPointer(h, kOfxImagePropData, 0, &p);
    gProp->propGetIntN(h, kOfxImagePropBounds, 4, &b.x1);
    gProp->propGetInt(h, kOfxImagePropRowBytes, 0, &rowBytes);
    gProp->propGetString(h, kOfxImageEffectPropPixelDepth, 0, &depth);
    gProp->propGetString(h, kOfxImageEffectPropComponents, 0, &comp);
    if (!p || !depth || !comp) return false;
    data = (char*)p;
    if (!std::strcmp(depth, kOfxBitDepthByte)) bytes = 1; else if (!std::strcmp(depth, kOfxBitDepthShort)) bytes = 2; else if (!std::strcmp(depth, kOfxBitDepthFloat)) bytes = 4; else return false;
    if (!std::strcmp(comp, kOfxImageComponentRGBA)) comps = 4; else if (!std::strcmp(comp, kOfxImageComponentRGB)) comps = 3; else return false;
    return b.x2 > b.x1 && b.y2 > b.y1;
  }
  ~Image() { if (h) gFx->clipReleaseImage(h); }
  char* at(int x, int y) const { return data + (long)(y - b.y1) * rowBytes + (long)(x - b.x1) * comps * bytes; }
  Px get(int x, int y) const {
    if (x < b.x1 || y < b.y1 || x >= b.x2 || y >= b.y2) return { 0, 0, 0, 0 };
    const char* p = at(x, y); float v[4] = { 0, 0, 0, 1 };
    for (int c = 0; c < comps; c++)
      v[c] = bytes == 1 ? ((const unsigned char*)p)[c] / 255.f : bytes == 2 ? ((const unsigned short*)p)[c] / 65535.f : ((const float*)p)[c];
    return { v[0], v[1], v[2], v[3] };
  }
  void set(int x, int y, Px q) const {
    char* p = at(x, y); float v[4] = { q.r, q.g, q.b, q.a };
    for (int c = 0; c < comps; c++) {
      if (bytes == 1) ((unsigned char*)p)[c] = (unsigned char)(clamp01(v[c]) * 255 + .5f);
      else if (bytes == 2) ((unsigned short*)p)[c] = (unsigned short)(clamp01(v[c]) * 65535 + .5f);
      else ((float*)p)[c] = v[c];
    }
  }
};

// A or B may be absent (filter use): absent = transparent.
struct Scene {
  const Image* A; const Image* B; float W, H, x0, y0;
  Px s(const Image* i, float u, float v) const {
    if (!i) return { 0, 0, 0, 0 };
    return i->get((int)std::floor(x0 + u), (int)std::floor(y0 + v));
  }
  Px blur(const Image* i, float u, float v, float r) const {
    if (r < .5f) return s(i, u, v);
    Px t = { 0, 0, 0, 0 };
    for (int k = 0; k < 24; k++) {  // spiral kernel
      float a = k * 2.39996f, d = r * std::sqrt((k + .5f) / 24.f);
      Px q = s(i, std::min(W - 1, std::max(0.f, u + std::cos(a) * d)), std::min(H - 1, std::max(0.f, v + std::sin(a) * d)));
      t.r += q.r / 24; t.g += q.g / 24; t.b += q.b / 24; t.a += q.a / 24;
    }
    return t;
  }
};

// u, v: pixel position with v measured upwards (OFX convention). p: 0..1
static Px pixel(Kind k, const Scene& S, float u, float v, float p, float strength) {
  const float e = p < .5f ? 4 * p * p * p : 1 - std::pow(-2 * p + 2, 3.f) / 2, bell = std::sin(p * 3.14159265f);
  const Image* half = p < .5f ? S.A : S.B;
  const float W = S.W, H = S.H, top = H - 1 - v, cx = u - W / 2, cy = v - H / 2;
  auto pick = [&](bool showB) { return S.s(showB ? S.B : S.A, u, v); };
  auto tint = [&](Px c, float r, float g, float b, float amt) { amt = clamp01(amt); return mix(c, Px{ r, g, b, 1 }, amt); };
  switch (k) {
    case DISSOLVE: return mix(S.s(S.A, u, v), S.s(S.B, u, v), p);
    case WHITE_FLASH: return tint(S.s(half, u, v), 1, 1, 1, bell * bell * strength);
    case BLACK_DIP: return tint(S.s(half, u, v), 0, 0, 0, bell * bell * strength);
    case GOLD_FLASH: return tint(S.s(half, u, v), 1, .82f, .42f, bell * bell * strength);
    case GLOW: {
      Px c = mix(S.s(S.A, u, v), S.s(S.B, u, v), e), g = S.blur(half, u, v, bell * H * .03f);
      float fall = std::max(0.f, 1 - std::sqrt(cx * cx + cy * cy) / (W * .7f)), a = bell * strength;
      c.r += (g.r * .8f + fall) * a; c.g += (g.g * .8f + fall * .67f) * a; c.b += (g.b * .8f + fall * .24f) * a; c.a = clamp01(c.a + fall * a);
      return c;
    }
    case SOFT_BLUR: return S.blur(half, u, v, bell * H * .06f * strength);
    case ZOOM_IN: case ZOOM_OUT: {
      float s1 = k == ZOOM_IN ? 2.5f : .4f, s2 = k == ZOOM_IN ? .4f : 2.5f;
      float s = p < .5f ? 1 + (s1 - 1) * e * 2 : 1 + (s2 - 1) * (1 - e) * 2;
      return S.blur(half, W / 2 + cx / s, H / 2 + cy / s, bell * H * .02f * strength);
    }
    case SPIN: {
      float a = (p < .5f ? e : e - 1) * 6.2831853f, ca = std::cos(a), sa = std::sin(a);
      return S.blur(half, W / 2 + cx * ca - cy * sa, H / 2 + cx * sa + cy * ca, bell * H * .008f * strength);
    }
    case WIPE_LEFT: return pick(u >= W * (1 - e));
    case WIPE_RIGHT: return pick(u < W * e);
    case WIPE_UP: return pick(top >= H * (1 - e));
    case WIPE_DOWN: return pick(top < H * e);
    case CIRCLE: return pick(std::sqrt(cx * cx + cy * cy) < e * std::sqrt(W * W + H * H) / 2);
    case DIAMOND: return pick(std::fabs(cx) + std::fabs(cy) < e * (W + H) / 2);
    case CLOCK: { float a = std::atan2(cx, cy); if (a < 0) a += 6.2831853f; return pick(a < e * 6.2831853f); }
    case BLINDS: return pick(std::fmod(top, H / 12) < (H / 12) * e);
    case CHECKER: { float s = W / 16; int i = int(u / s), j = int(top / s); float q = clamp01(e * 2 - ((i + j) % 2)); return pick(std::fmod(u, s) < s * q && q > 0); }
    case PIXELS: { float s = std::max(2.f, W / 48); return pick(rnd(int(u / s) * 97 + int(top / s)) < e); }
    case LIGHT_LEAK: {
      float t = clamp01(p * 2 - .5f); Px c = mix(S.s(S.A, u, v), S.s(S.B, u, v), t);
      for (int i = 0; i < 6; i++) {
        float px = W * (-.3f + p * 1.6f) + (rnd(i + 30) - .5f) * W * .6f, py = rnd(i + 45) * H, r = H * (.4f + rnd(i) * .6f);
        float a = std::max(0.f, 1 - std::sqrt((u - px) * (u - px) + (v - py) * (v - py)) / r) * bell * .85f * strength;
        c.r += a; c.g += a * (i % 2 ? .75f : .5f); c.b += a * .1f; c.a = clamp01(c.a + a);
      }
      return c;
    }
    case SLICE_GLITCH: {
      int band = int(top / (H / 24)), f = int(p * 30);
      float o = rnd(band + f * 7) > .4f ? (rnd(band * 3 + f) - .5f) * W * .3f * bell * strength : 0;
      return S.s(half, u - o, v);
    }
    case RGB_SPLIT: {
      float d = W * .04f * bell * strength; Px l = S.s(half, u + d, v), c = S.s(half, u, v), r = S.s(half, u - d, v);
      return { l.r, c.g, r.b, std::max(c.a, std::max(l.a, r.a)) };
    }
    default: return pick(p >= .5f);
  }
}

struct Instance {
  bool transition = false;
  OfxImageClipHandle src = nullptr, from = nullptr, to = nullptr, out = nullptr;
  OfxParamHandle progress = nullptr, duration = nullptr, direction = nullptr, strength = nullptr;
};

static Instance* instanceOf(OfxImageEffectHandle fx) {
  OfxPropertySetHandle p; void* d = nullptr;
  gFx->getPropertySet(fx, &p);
  gProp->propGetPointer(p, kOfxPropInstanceData, 0, &d);
  return (Instance*)d;
}

static OfxStatus describe(Kind k, OfxImageEffectHandle fx) {
  OfxPropertySetHandle p;
  gFx->getPropertySet(fx, &p);
  gProp->propSetString(p, kOfxPropLabel, 0, NAMES[k]);
  gProp->propSetString(p, kOfxImageEffectPluginPropGrouping, 0, "FX Studio Pro");
  gProp->propSetString(p, kOfxImageEffectPropSupportedContexts, 0, kOfxImageEffectContextFilter);
  gProp->propSetString(p, kOfxImageEffectPropSupportedContexts, 1, kOfxImageEffectContextTransition);
  gProp->propSetString(p, kOfxImageEffectPropSupportedPixelDepths, 0, kOfxBitDepthByte);
  gProp->propSetString(p, kOfxImageEffectPropSupportedPixelDepths, 1, kOfxBitDepthShort);
  gProp->propSetString(p, kOfxImageEffectPropSupportedPixelDepths, 2, kOfxBitDepthFloat);
  gProp->propSetInt(p, kOfxImageEffectPropSupportsTiles, 0, 0);
  gProp->propSetInt(p, kOfxImageEffectPropTemporalClipAccess, 0, 0);
  gProp->propSetString(p, kOfxImageEffectPluginRenderThreadSafety, 0, kOfxImageEffectRenderFullySafe);
  return kOfxStatOK;
}

static void defineClip(OfxImageEffectHandle fx, const char* name) {
  OfxPropertySetHandle p;
  gFx->clipDefine(fx, name, &p);
  gProp->propSetString(p, kOfxImageEffectPropSupportedComponents, 0, kOfxImageComponentRGBA);
  gProp->propSetString(p, kOfxImageEffectPropSupportedComponents, 1, kOfxImageComponentRGB);
  gProp->propSetInt(p, kOfxImageEffectPropSupportsTiles, 0, 0);
}

static OfxStatus describeInContext(OfxImageEffectHandle fx, OfxPropertySetHandle in) {
  char* ctx = nullptr;
  gProp->propGetString(in, kOfxImageEffectPropContext, 0, &ctx);
  const bool transition = ctx && !std::strcmp(ctx, kOfxImageEffectContextTransition);
  if (transition) { defineClip(fx, "SourceFrom"); defineClip(fx, "SourceTo"); } else defineClip(fx, "Source");
  defineClip(fx, "Output");
  OfxParamSetHandle set; OfxPropertySetHandle p;
  gFx->getParamSet(fx, &set);
  auto number = [&](const char* type, const char* name, const char* label, double def, double lo, double hi) {
    gParam->paramDefine(set, type, name, &p);
    gProp->propSetString(p, kOfxPropLabel, 0, label);
    if (!std::strcmp(type, kOfxParamTypeInteger)) { gProp->propSetInt(p, kOfxParamPropDefault, 0, (int)def); gProp->propSetInt(p, kOfxParamPropMin, 0, (int)lo); gProp->propSetInt(p, kOfxParamPropMax, 0, (int)hi); gProp->propSetInt(p, kOfxParamPropDisplayMin, 0, (int)lo); gProp->propSetInt(p, kOfxParamPropDisplayMax, 0, (int)hi); }
    else { gProp->propSetDouble(p, kOfxParamPropDefault, 0, def); gProp->propSetDouble(p, kOfxParamPropMin, 0, lo); gProp->propSetDouble(p, kOfxParamPropMax, 0, hi); gProp->propSetDouble(p, kOfxParamPropDisplayMin, 0, lo); gProp->propSetDouble(p, kOfxParamPropDisplayMax, 0, hi); }
  };
  if (transition) {
    number(kOfxParamTypeDouble, kOfxImageEffectTransitionParamName, "Transition", 0, 0, 1);
  } else {
    gParam->paramDefine(set, kOfxParamTypeChoice, "direction", &p);
    gProp->propSetString(p, kOfxPropLabel, 0, "Kahan lagana hai");
    gProp->propSetString(p, kOfxParamPropChoiceOption, 0, "Clip ke shuru me (In)");
    gProp->propSetString(p, kOfxParamPropChoiceOption, 1, "Clip ke aakhir me (Out)");
    gProp->propSetInt(p, kOfxParamPropDefault, 0, 0);
    number(kOfxParamTypeInteger, "duration", "Duration (frames)", 25, 2, 600);
  }
  number(kOfxParamTypeDouble, "strength", "Strength", 1, 0, 2);
  return kOfxStatOK;
}

static OfxStatus createInstance(OfxImageEffectHandle fx) {
  OfxPropertySetHandle p; OfxParamSetHandle set;
  gFx->getPropertySet(fx, &p);
  gFx->getParamSet(fx, &set);
  Instance* d = new (std::nothrow) Instance;
  if (!d) return kOfxStatErrMemory;
  char* ctx = nullptr;
  gProp->propGetString(p, kOfxImageEffectPropContext, 0, &ctx);
  d->transition = ctx && !std::strcmp(ctx, kOfxImageEffectContextTransition);
  if (d->transition) {
    gFx->clipGetHandle(fx, "SourceFrom", &d->from, nullptr);
    gFx->clipGetHandle(fx, "SourceTo", &d->to, nullptr);
    gParam->paramGetHandle(set, kOfxImageEffectTransitionParamName, &d->progress, nullptr);
  } else {
    gFx->clipGetHandle(fx, "Source", &d->src, nullptr);
    gParam->paramGetHandle(set, "duration", &d->duration, nullptr);
    gParam->paramGetHandle(set, "direction", &d->direction, nullptr);
  }
  gFx->clipGetHandle(fx, "Output", &d->out, nullptr);
  gParam->paramGetHandle(set, "strength", &d->strength, nullptr);
  gProp->propSetPointer(p, kOfxPropInstanceData, 0, d);
  return kOfxStatOK;
}

static OfxStatus render(Kind k, OfxImageEffectHandle fx, OfxPropertySetHandle in) {
  Instance* d = instanceOf(fx);
  if (!d) return kOfxStatFailed;
  double t = 0; OfxRectI win = { 0, 0, 0, 0 };
  gProp->propGetDouble(in, kOfxPropTime, 0, &t);
  gProp->propGetIntN(in, kOfxImageEffectPropRenderWindow, 4, &win.x1);
  double strength = 1, progress = 0;
  gParam->paramGetValueAtTime(d->strength, t, &strength);

  Image out, a, b;
  OfxPropertySetHandle h = nullptr;
  if (gFx->clipGetImage(d->out, t, nullptr, &h) != kOfxStatOK || !out.load(h)) return kOfxStatFailed;
  const Image* A = nullptr; const Image* B = nullptr;
  auto fetch = [&](OfxImageClipHandle c, Image& img) -> const Image* {
    OfxPropertySetHandle s = nullptr;
    return gFx->clipGetImage(c, t, nullptr, &s) == kOfxStatOK && img.load(s) ? &img : nullptr;
  };
  if (d->transition) {
    gParam->paramGetValueAtTime(d->progress, t, &progress);
    A = fetch(d->from, a); B = fetch(d->to, b);
  } else {
    int frames = 25, dir = 0;
    gParam->paramGetValueAtTime(d->duration, t, &frames);
    gParam->paramGetValueAtTime(d->direction, t, &dir);
    double range[2] = { 0, 0 };
    OfxPropertySetHandle cp = nullptr;
    gFx->clipGetPropertySet(d->src, &cp);
    gProp->propGetDoubleN(cp, kOfxImageEffectPropFrameRange, 2, range);
    if (frames < 2) frames = 2;
    progress = dir == 0 ? (t - range[0]) / (frames - 1) : (t - (range[1] - frames)) / (frames - 1);
    const Image* clip = fetch(d->src, a);
    if (dir == 0) B = clip; else A = clip;
  }
  const Image* ref = A ? A : B;
  if (!ref) return kOfxStatFailed;
  const float p = clamp01((float)progress);
  Scene S = { A, B, float(ref->b.x2 - ref->b.x1), float(ref->b.y2 - ref->b.y1), float(ref->b.x1), float(ref->b.y1) };
  const int x1 = std::max(win.x1, out.b.x1), x2 = std::min(win.x2, out.b.x2), y1 = std::max(win.y1, out.b.y1), y2 = std::min(win.y2, out.b.y2);
  for (int y = y1; y < y2; y++) {
    if (gFx->abort(fx)) break;
    for (int x = x1; x < x2; x++) {
      const float u = x - S.x0 + .5f, v = y - S.y0 + .5f;
      Px q;
      // exact endpoints, so the untouched part of a clip is never altered
      if (p <= 0) q = S.s(A ? A : (d->transition ? A : nullptr), u, v);
      else if (p >= 1) q = S.s(B, u, v);
      else q = pixel(k, S, u, v, p, (float)strength);
      // a filter has no other clip: at its outer end the picture is simply the effect over transparency
      if (!d->transition && p <= 0 && !A) q = pixel(k, S, u, v, 0, (float)strength);
      if (!d->transition && p >= 1 && !B) q = pixel(k, S, u, v, 1, (float)strength);
      out.set(x, y, q);
    }
  }
  return kOfxStatOK;
}

static OfxStatus entry(Kind k, const char* action, const void* handle, OfxPropertySetHandle in, OfxPropertySetHandle) {
  OfxImageEffectHandle fx = (OfxImageEffectHandle)handle;
  if (!std::strcmp(action, kOfxActionLoad)) {
    if (!gHost) return kOfxStatErrMissingHostFeature;
    gProp = (const OfxPropertySuiteV1*)gHost->fetchSuite(gHost->host, kOfxPropertySuite, 1);
    gFx = (const OfxImageEffectSuiteV1*)gHost->fetchSuite(gHost->host, kOfxImageEffectSuite, 1);
    gParam = (const OfxParameterSuiteV1*)gHost->fetchSuite(gHost->host, kOfxParameterSuite, 1);
    return gProp && gFx && gParam ? kOfxStatOK : kOfxStatErrMissingHostFeature;
  }
  if (!std::strcmp(action, kOfxActionUnload)) return kOfxStatOK;
  if (!std::strcmp(action, kOfxActionDescribe)) return describe(k, fx);
  if (!std::strcmp(action, kOfxImageEffectActionDescribeInContext)) return describeInContext(fx, in);
  if (!std::strcmp(action, kOfxActionCreateInstance)) return createInstance(fx);
  if (!std::strcmp(action, kOfxActionDestroyInstance)) { delete instanceOf(fx); return kOfxStatOK; }
  if (!std::strcmp(action, kOfxImageEffectActionRender)) return render(k, fx, in);
  return kOfxStatReplyDefault;
}

template <int K> static OfxStatus mainEntry(const char* a, const void* h, OfxPropertySetHandle i, OfxPropertySetHandle o) { return entry((Kind)K, a, h, i, o); }
static void setHost(OfxHost* h) { gHost = h; }

static OfxPlugin plugins[KIND_COUNT];
static char ids[KIND_COUNT][48];
template <int K> struct Fill { static void run() {
  Fill<K - 1>::run();
  std::strcpy(ids[K - 1], "com.fxstudiopro.t");
  std::strcat(ids[K - 1], (K - 1) < 10 ? "0" : "");
  char num[8]; int n = K - 1, len = 0; do { num[len++] = char('0' + n % 10); n /= 10; } while (n);
  char* e = ids[K - 1] + std::strlen(ids[K - 1]); while (len) *e++ = num[--len]; *e = 0;
  plugins[K - 1] = { kOfxImageEffectPluginApi, 1, ids[K - 1], 1, 0, setHost, mainEntry<K - 1> };
} };
template <> struct Fill<0> { static void run() {} };

EXPORT int OfxGetNumberOfPlugins(void) { return KIND_COUNT; }
EXPORT OfxPlugin* OfxGetPlugin(int i) {
  static bool ready = (Fill<KIND_COUNT>::run(), true);
  (void)ready;
  return i >= 0 && i < KIND_COUNT ? &plugins[i] : nullptr;
}

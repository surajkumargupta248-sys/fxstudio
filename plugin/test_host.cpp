// Minimal OpenFX host: loads the plugin and runs every effect in both contexts and all pixel depths.
#include <cstdio>
#include <cstring>
#include <cstdarg>
#include <cstdlib>
#include <map>
#include <string>
#include <vector>
#include <dlfcn.h>
#include "ofxImageEffect.h"
struct Val { std::map<int, void*> p; std::map<int, int> i; std::map<int, double> d; std::map<int, std::string> s; };
struct OfxPropertySetStruct { std::map<std::string, Val> v; };
typedef OfxPropertySetStruct PS;
#define G(T, field) if (!h->v.count(n) || !h->v[n].field.count(x)) return kOfxStatErrUnknown;
static OfxStatus sp(OfxPropertySetHandle h, const char* n, int x, void* v) { h->v[n].p[x] = v; return 0; }
static OfxStatus ss(OfxPropertySetHandle h, const char* n, int x, const char* v) { h->v[n].s[x] = v; return 0; }
static OfxStatus sd(OfxPropertySetHandle h, const char* n, int x, double v) { h->v[n].d[x] = v; return 0; }
static OfxStatus si(OfxPropertySetHandle h, const char* n, int x, int v) { h->v[n].i[x] = v; return 0; }
static OfxStatus gp(OfxPropertySetHandle h, const char* n, int x, void** v) { G(void*, p) *v = h->v[n].p[x]; return 0; }
static OfxStatus gs(OfxPropertySetHandle h, const char* n, int x, char** v) { G(char*, s) *v = (char*)h->v[n].s[x].c_str(); return 0; }
static OfxStatus gd(OfxPropertySetHandle h, const char* n, int x, double* v) { G(double, d) *v = h->v[n].d[x]; return 0; }
static OfxStatus gi(OfxPropertySetHandle h, const char* n, int x, int* v) { G(int, i) *v = h->v[n].i[x]; return 0; }
static OfxStatus gdn(OfxPropertySetHandle h, const char* n, int c, double* v) { for (int k = 0; k < c; k++) if (gd(h, n, k, v + k)) return 1; return 0; }
static OfxStatus gin(OfxPropertySetHandle h, const char* n, int c, int* v) { for (int k = 0; k < c; k++) if (gi(h, n, k, v + k)) return 1; return 0; }
static PS effectProps, clipProps[4], paramProps[8], imgProps[4];
static std::map<std::string, int> clipIds; static std::map<std::string, double> params;
static std::vector<std::string> paramNames;
static int released = 0, fetched = 0;
static OfxStatus gps(OfxImageEffectHandle, OfxPropertySetHandle* p) { *p = &effectProps; return 0; }
static OfxStatus gpas(OfxImageEffectHandle, OfxParamSetHandle* p) { *p = (OfxParamSetHandle)1; return 0; }
static int clipId(const char* n) { if (!clipIds.count(n)) { int k = (int)clipIds.size(); clipIds[n] = k; } return clipIds[n]; }
static OfxStatus cdef(OfxImageEffectHandle, const char* n, OfxPropertySetHandle* p) { *p = &clipProps[clipId(n)]; return 0; }
static OfxStatus cgh(OfxImageEffectHandle, const char* n, OfxImageClipHandle* c, OfxPropertySetHandle*) { if (!clipIds.count(n)) return 1; *c = (OfxImageClipHandle)(long)(clipIds[n] + 1); return 0; }
static OfxStatus cgps(OfxImageClipHandle c, OfxPropertySetHandle* p) { *p = &clipProps[(long)c - 1]; return 0; }
static OfxStatus cgi(OfxImageClipHandle c, OfxTime, const OfxRectD*, OfxPropertySetHandle* p) { *p = &imgProps[(long)c - 1]; fetched++; return 0; }
static OfxStatus crel(OfxPropertySetHandle) { released++; return 0; }
static int noAbort(OfxImageEffectHandle) { return 0; }
static OfxStatus pdef(OfxParamSetHandle, const char*, const char* n, OfxPropertySetHandle* p) { paramNames.push_back(n); PS* s = &paramProps[paramNames.size() - 1]; s->v.clear(); if (p) *p = s; return 0; }
static OfxStatus pgh(OfxParamSetHandle, const char* n, OfxParamHandle* h, OfxPropertySetHandle*) { for (size_t k = 0; k < paramNames.size(); k++) if (paramNames[k] == n) { *h = (OfxParamHandle)(k + 1); return 0; } return 1; }
static OfxStatus pget(OfxParamHandle h, OfxTime, ...) {
  va_list a; va_start(a, h); std::string n = paramNames[(long)h - 1];
  if (n == "duration" || n == "direction") *va_arg(a, int*) = (int)params[n]; else *va_arg(a, double*) = params[n];
  va_end(a); return 0;
}
static OfxPropertySuiteV1 props; static OfxImageEffectSuiteV1 fxs; static OfxParameterSuiteV1 pars;
static const void* fetchSuite(OfxPropertySetHandle, const char* n, int) { return !strcmp(n, kOfxPropertySuite) ? (const void*)&props : !strcmp(n, kOfxImageEffectSuite) ? (const void*)&fxs : !strcmp(n, kOfxParameterSuite) ? (const void*)&pars : nullptr; }
int main(int, char** argv) {
  props.propSetPointer = sp; props.propSetString = ss; props.propSetDouble = sd; props.propSetInt = si; props.propGetPointer = gp; props.propGetString = gs; props.propGetDouble = gd; props.propGetInt = gi; props.propGetDoubleN = gdn; props.propGetIntN = gin;
  fxs.getPropertySet = gps; fxs.getParamSet = gpas; fxs.clipDefine = cdef; fxs.clipGetHandle = cgh; fxs.clipGetPropertySet = cgps; fxs.clipGetImage = cgi; fxs.clipReleaseImage = crel; fxs.abort = noAbort;
  pars.paramDefine = pdef; pars.paramGetHandle = pgh; pars.paramGetValueAtTime = pget;
  void* so = dlopen(argv[1], RTLD_NOW); if (!so) { puts(dlerror()); return 1; }
  auto count = (int (*)())dlsym(so, "OfxGetNumberOfPlugins"); auto get = (OfxPlugin * (*)(int)) dlsym(so, "OfxGetPlugin");
  static PS hostProps; OfxHost host = { &hostProps, fetchSuite };
  const int W = 96, H = 54; int fails = 0, runs = 0;
  const char* depths[3] = { kOfxBitDepthByte, kOfxBitDepthShort, kOfxBitDepthFloat };
  for (int n = 0; n < count(); n++) for (int ctx = 0; ctx < 2; ctx++) for (int dp = 0; dp < 3; dp++) {
    OfxPlugin* P = get(n); P->setHost(&host); clipIds.clear(); paramNames.clear(); effectProps.v.clear(); params.clear(); params["strength"] = 1; params["duration"] = 11;
    auto call = [&](const char* a, PS* in) { return P->mainEntry(a, (void*)1, in, nullptr); };
    if (call(kOfxActionLoad, nullptr) || call(kOfxActionDescribe, nullptr)) { puts("load fail"); return 1; }
    const char* context = ctx ? kOfxImageEffectContextTransition : kOfxImageEffectContextFilter;
    PS in; in.v[kOfxImageEffectPropContext].s[0] = context;
    call(kOfxImageEffectActionDescribeInContext, &in);
    effectProps.v[kOfxImageEffectPropContext].s[0] = context;
    if (call(kOfxActionCreateInstance, nullptr)) { puts("create fail"); return 1; }
    const int bytes = dp == 0 ? 1 : dp == 1 ? 2 : 4;
    std::vector<unsigned char> buf[4];
    for (auto& c : clipIds) {
      int k = c.second; buf[k].assign((size_t)W * H * 4 * bytes + 64, 0);
      for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) for (int ch = 0; ch < 4; ch++) {
        float v = ch == 3 ? 1 : (k == 0 ? (x + ch * 20) % 64 / 90.f : .9f - (y + ch * 9) % 40 / 80.f); size_t o = ((size_t)y * W + x) * 4 + ch;
        if (dp == 0) buf[k][o] = (unsigned char)(v * 255); else if (dp == 1) ((unsigned short*)buf[k].data())[o] = (unsigned short)(v * 65535); else ((float*)buf[k].data())[o] = v;
      }
      PS& I = imgProps[k]; I.v.clear(); I.v[kOfxImagePropData].p[0] = buf[k].data();
      int b[4] = { 0, 0, W, H }; for (int q = 0; q < 4; q++) I.v[kOfxImagePropBounds].i[q] = b[q];
      I.v[kOfxImagePropRowBytes].i[0] = W * 4 * bytes; I.v[kOfxImageEffectPropPixelDepth].s[0] = depths[dp]; I.v[kOfxImageEffectPropComponents].s[0] = kOfxImageComponentRGBA;
      clipProps[k].v[kOfxImageEffectPropFrameRange].d[0] = 0; clipProps[k].v[kOfxImageEffectPropFrameRange].d[1] = 100;
    }
    int outId = clipIds["Output"];
    auto renderAt = [&](double t) {
      PS r; r.v[kOfxPropTime].d[0] = t; int w[4] = { 0, 0, W, H }; for (int q = 0; q < 4; q++) r.v[kOfxImageEffectPropRenderWindow].i[q] = w[q];
      if (call(kOfxImageEffectActionRender, &r)) { fails++; printf("render fail %d\n", n); }
      runs++; return buf[outId];
    };
    fetched = released = 0;
    bool ok;
    if (ctx) {
      params["Transition"] = 0; auto a = renderAt(0); params["Transition"] = .5; auto m = renderAt(1); params["Transition"] = 1; auto z = renderAt(2);
      size_t len = (size_t)W * H * 4 * bytes;
      ok = !memcmp(a.data(), buf[clipIds["SourceFrom"]].data(), len) && !memcmp(z.data(), buf[clipIds["SourceTo"]].data(), len) && m != a && m != z;
    } else {
      size_t len = (size_t)W * H * 4 * bytes; auto src = [&] { return buf[clipIds["Source"]]; };
      params["direction"] = 0; auto mid = renderAt(5); auto full = renderAt(50);
      ok = !memcmp(full.data(), src().data(), len) && memcmp(mid.data(), src().data(), len);
      params["direction"] = 1; auto before = renderAt(50); auto outMid = renderAt(94);
      ok = ok && !memcmp(before.data(), src().data(), len) && memcmp(outMid.data(), src().data(), len);
    }
    if (!ok) { fails++; printf("wrong picture: plugin %d context %d depth %d\n", n, ctx, dp); }
    if (fetched != released) { fails++; puts("image leak"); }
    call(kOfxActionDestroyInstance, nullptr);
  }
  printf("%d plugins, %d renders, %d failures\n", count(), runs, fails);
  return fails ? 1 : 0;
}

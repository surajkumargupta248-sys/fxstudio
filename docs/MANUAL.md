# FX Studio Pro - User Manual

## Install
1. `FXStudioPro-Setup-1.0.0.exe` chalayein. Yeh code-signed nahi hai, isliye Windows "Windows protected your PC" dikha sakta hai: **More info > Run anyway**.
2. Folder chunein, Install dabayein. Alag se kuch install nahi karna (FFmpeg aur AI model andar hain). Internet ki zaroorat nahi.
3. Uninstall: Windows Settings > Apps > FX Studio Pro.

Requirement: Windows 10/11 64-bit. GPU (DirectX 12) ho to AI tez chalta hai, warna CPU.

## AI Video Masking
Open Video (ya file drag karein) > AI Track > preview me Overlay / Matte / Cutout dekhein > Export Matte / Export Alpha / Cutout.
Box selection: "+ Add" = sirf yeh vyakti, "- Remove" = yeh vyakti hatao. Chipke hue do log ek subject gine jate hain.
AI sirf insaan ko pehchanta hai.

## Subject Highlighter
Open Video > Track Entire > effect chunein > Controls me badlein > Save / Export.

## Text Animation
Preset click (preview), double-click (text edit) > Save MOV.

## Trending Animation
Photos drag karein > template, ratio aur settings chunein > Save MOV.

## Transitions
Clip A aur Clip B load karein > transition chunein > Apply / Export. Result ek tayyar clip hai (A, transition, B).
Glow, Light Leak, Flash aur kuch Cinematic effects sirf alpha overlay ki tarah bhi export hote hain.

## Beat Map
Gaana kholein > markers jaanchein (double-click se add/remove) > EDIUS marker CSV export > EDIUS me Sequence Marker list > Import.

## Command Wheel
App me Ctrl+Space, kahin se bhi Ctrl+Alt+W.

## EDIUS
Export ke baad "EDIUS Bin me drag karein" button ko pakad kar Bin me chhodein. Alpha na dikhe to format "QuickTime Animation" ya "PNG sequence" chunein.

## Problem aaye to
EDIUS / Help page par log file ka path likha hai. GPU error aaye to side me "CPU only" chunein.

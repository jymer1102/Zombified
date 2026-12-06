using System;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.Rendering;

public static class LayerUtil
{
    static int Get(string n) { int l = LayerMask.NameToLayer(n); return l < 0 ? 0 : l; }
    public static int Player => Get("Player");
    public static int Zombie => Get("Zombie");
    public static int Corpse => Get("Corpse");

    public static void SetLayerRecursive(GameObject go, int layer)
    {
        go.layer = layer;
        foreach (Transform c in go.transform) SetLayerRecursive(c.gameObject, layer);
    }

    /// <summary>Layers that bullets and blood should never collide with.</summary>
    public static int WorldMask()
    {
        int mask = ~0;
        mask &= ~(1 << LayerMask.NameToLayer("Ignore Raycast"));
        if (Player != 0) mask &= ~(1 << Player);
        return mask;
    }
    public static int ParticleWorldMask()
    {
        int mask = WorldMask();
        if (Zombie != 0) mask &= ~(1 << Zombie);
        if (Corpse != 0) mask &= ~(1 << Corpse);
        return mask;
    }

    public static void SetupCollisionMatrix()
    {
        int p = Player, z = Zombie, c = Corpse;
        if (p != 0 && c != 0) Physics.IgnoreLayerCollision(p, c, true);
        if (z != 0) Physics.IgnoreLayerCollision(z, z, true);
        if (z != 0 && c != 0) Physics.IgnoreLayerCollision(z, c, true);
    }
}

/// <summary>Reflection helpers so HDRP volume overrides can be tuned without hard compile-time dependencies on every class name.</summary>
public static class VolumeUtil
{
    static readonly Dictionary<string, Type> typeCache = new Dictionary<string, Type>();

    public static Type FindType(string simpleName)
    {
        if (typeCache.TryGetValue(simpleName, out var t)) return t;
        foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
        {
            Type[] types;
            try { types = asm.GetTypes(); } catch { continue; }
            foreach (var ty in types)
            {
                if (ty.Name == simpleName && typeof(VolumeComponent).IsAssignableFrom(ty)) { typeCache[simpleName] = ty; return ty; }
            }
        }
        typeCache[simpleName] = null;
        return null;
    }

    public static VolumeComponent Get(VolumeProfile profile, params string[] names)
    {
        if (profile == null) return null;
        foreach (var n in names)
            foreach (var c in profile.components)
                if (c != null && c.GetType().Name == n) return c;
        return null;
    }

    public static VolumeComponent GetOrAdd(VolumeProfile profile, params string[] names)
    {
        var existing = Get(profile, names);
        if (existing != null) return existing;
        foreach (var n in names)
        {
            var t = FindType(n);
            if (t != null) { var c = profile.Add(t, true); c.active = true; return c; }
        }
        return null;
    }

    public static bool Set(VolumeComponent c, string field, object value)
    {
        if (c == null) return false;
        var f = c.GetType().GetField(field, BindingFlags.Public | BindingFlags.Instance | BindingFlags.FlattenHierarchy);
        if (f == null) return false;
        var p = f.GetValue(c) as VolumeParameter;
        if (p == null) return false;
        var vp = p.GetType().GetProperty("value");
        if (vp == null) return false;
        try
        {
            object v = value;
            Type t = vp.PropertyType;
            if (t.IsEnum) v = value is string s ? Enum.Parse(t, s, true) : Enum.ToObject(t, Convert.ToInt32(value));
            else if (t == typeof(float)) v = Convert.ToSingle(value);
            else if (t == typeof(int)) v = Convert.ToInt32(value);
            else if (t == typeof(bool)) v = Convert.ToBoolean(value);
            vp.SetValue(p, v);
            p.overrideState = true;
            return true;
        }
        catch (Exception e) { Debug.LogWarning($"[Zombified] Could not set {c.GetType().Name}.{field}: {e.Message}"); return false; }
    }

    /// <summary>Sets the first field name that exists. Returns true if any worked.</summary>
    public static bool SetAny(VolumeComponent c, object value, params string[] fields)
    {
        bool ok = false;
        foreach (var f in fields) ok |= Set(c, f, value);
        return ok;
    }

    public static object Read(VolumeComponent c, string field)
    {
        if (c == null) return null;
        var f = c.GetType().GetField(field, BindingFlags.Public | BindingFlags.Instance | BindingFlags.FlattenHierarchy);
        var p = f?.GetValue(c) as VolumeParameter;
        return p?.GetType().GetProperty("value")?.GetValue(p);
    }
}

public static class RTUtil
{
    static PropertyInfo prop = typeof(Renderer).GetProperty("rayTracingMode");
    /// <summary>mode: Off, Static, DynamicTransform, DynamicGeometry</summary>
    public static void SetMode(Renderer r, string mode)
    {
        if (r == null || prop == null) return;
        try { prop.SetValue(r, Enum.Parse(prop.PropertyType, mode)); } catch { }
    }
    public static void SetModeRecursive(GameObject go, string mode)
    {
        foreach (var r in go.GetComponentsInChildren<Renderer>(true)) SetMode(r, mode);
    }
}

public static class RandomUtil
{
    public static Vector3 InCone(Vector3 dir, float degrees)
    {
        if (degrees <= 0.001f) return dir;
        Vector3 up = Mathf.Abs(dir.y) > 0.95f ? Vector3.right : Vector3.up;
        Vector3 right = Vector3.Cross(up, dir).normalized;
        up = Vector3.Cross(dir, right);
        Vector2 c = UnityEngine.Random.insideUnitCircle * Mathf.Tan(degrees * Mathf.Deg2Rad);
        return (dir + right * c.x + up * c.y).normalized;
    }
}

/// <summary>Anything that makes noise (gunshots, grenades, sprinting) alerts nearby zombies.</summary>
public static class NoiseSystem
{
    public static readonly List<ZombieAI> Listeners = new List<ZombieAI>();
    public static void Emit(Vector3 position, float radius)
    {
        float r2 = radius * radius;
        for (int i = Listeners.Count - 1; i >= 0; i--)
        {
            var z = Listeners[i];
            if (z == null) { Listeners.RemoveAt(i); continue; }
            if ((z.transform.position - position).sqrMagnitude <= r2) z.Alert(position);
        }
    }
}

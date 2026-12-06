using System.Collections.Generic;
using UnityEngine;

public class GameObjectPool
{
    readonly GameObject template;
    readonly Transform root;
    readonly Stack<GameObject> free = new Stack<GameObject>();
    readonly int maxTotal;
    int total;

    public GameObjectPool(GameObject template, Transform root, int maxTotal = 64)
    {
        this.template = template; this.root = root; this.maxTotal = maxTotal;
        template.SetActive(false);
    }

    public GameObject Get(Vector3 pos, Quaternion rot)
    {
        GameObject go = null;
        while (free.Count > 0 && go == null) go = free.Pop();
        if (go == null)
        {
            if (total >= maxTotal) return null;
            go = Object.Instantiate(template, root);
            go.AddComponent<AutoReturn>();
            total++;
        }
        go.transform.SetPositionAndRotation(pos, rot);
        go.SetActive(true);
        return go;
    }

    public void Return(GameObject go)
    {
        if (go == null) return;
        go.SetActive(false);
        go.transform.SetParent(root, false);
        free.Push(go);
    }

    public GameObject GetTimed(Vector3 pos, Quaternion rot, float lifetime)
    {
        var go = Get(pos, rot);
        if (go != null) go.GetComponent<AutoReturn>().Arm(this, lifetime);
        return go;
    }
}

public class AutoReturn : MonoBehaviour
{
    GameObjectPool pool; float t;
    public void Arm(GameObjectPool p, float seconds) { pool = p; t = seconds; enabled = true; }
    void Update()
    {
        t -= Time.deltaTime;
        if (t <= 0f) { enabled = false; pool?.Return(gameObject); }
    }
}
